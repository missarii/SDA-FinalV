// subservers/early-childhood.js
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs/promises";
import nodemailer from "nodemailer";

const router = express.Router();

// ---------- FILE & MULTER ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_DIR = path.join(__dirname, "..", "public", "uploads");
await fs.mkdir(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const safe = `${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
    cb(null, safe);
  }
});
const upload = multer({ storage });

// ---------- EMAIL ----------
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: "onsolve.com.au@gmail.com", pass: "cgrayiylfrprbjgh" }
});

// ---------- MONGOOSE MODEL ----------
const ECISchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  name: String,
  address: String,
  serviceArea: String,
  availableHours: String,
  contactPhone: String,
  contactEmail: String,
  types: [String], // e.g., ["Occupational Therapy", "Speech Therapy"]
  description: String,
  photos: [String],
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const ECI = mongoose.models.ECI || mongoose.model("ECI", ECISchema);

// ---------- AUTH MIDDLEWARE ----------
const adminOnly = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ success: false });
  // Simple check - improve with proper JWT in production
  next();
};

// ---------- ROUTES ----------
router.get("/data", (req, res) => res.json({ message: "ECI backend ready" }));

// Create post
router.post("/post", async (req, res) => {
  try {
    const data = req.body;
    if (!data.posterEmail) return res.status(400).json({ success: false, message: "Email required" });
    const doc = await ECI.create({ ...data, photos: [] });
    res.json({ success: true, post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// Upload photo (max 1)
router.post("/:id/photo", upload.single("photos"), async (req, res) => {
  try {
    const doc = await ECI.findById(req.params.id);
    if (!doc || !req.file) return res.status(400).json({ success: false });
    const url = `/uploads/${req.file.filename}`;
    doc.photos = [url]; // Only one photo allowed
    doc.updatedAt = new Date();
    await doc.save();
    res.json({ success: true, photos: doc.photos });
  } catch (err) {
    res.status(500).json({ success: false });
  }
});

// Get pending
router.get("/pending", async (req, res) => {
  const list = await ECI.find({ status: "pending" }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Get approved (public)
router.get("/public", async (req, res) => {
  const list = await ECI.find({ status: "approved" }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Get by email
router.get("/mine", async (req, res) => {
  const { email } = req.query;
  if (!email) return res.status(400).json({ success: false });
  const list = await ECI.find({ posterEmail: email }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Approve
router.patch("/:id/approve", async (req, res) => {
  const doc = await ECI.findByIdAndUpdate(req.params.id, { status: "approved", rejectionNote: null }, { new: true });
  if (!doc) return res.status(404).json({ success: false });
  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your ECI listing was approved!",
      text: `Great news! "${doc.name}" is now live.`
    });
  } catch (e) {}
  res.json({ success: true });
});

// Reject
router.patch("/:id/reject", async (req, res) => {
  const { note } = req.body;
  const doc = await ECI.findByIdAndUpdate(req.params.id, { status: "rejected", rejectionNote: note || "No reason" }, { new: true });
  if (!doc) return res.status(404).json({ success: false });
  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your ECI listing was rejected",
      text: `Reason: ${note || "No reason provided"}`
    });
  } catch (e) {}
  res.json({ success: true });
});

// Update post
router.patch("/:id", async (req, res) => {
  const doc = await ECI.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail) return res.status(401).json({ success: false });

  Object.assign(doc, req.body);
  if (doc.status === "rejected") doc.status = "pending";
  doc.updatedAt = new Date();
  await doc.save();
  res.json({ success: true, post: doc });
});

// Delete post
router.delete("/:id", async (req, res) => {
  const doc = await ECI.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail && !req.body.adminOverride)
    return res.status(401).json({ success: false });

  for (const p of doc.photos) {
    try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(p))); } catch (_) {}
  }
  await ECI.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

// Delete photo
router.delete("/:id/photo", async (req, res) => {
  const { photoUrl, posterEmail } = req.body;
  const doc = await ECI.findById(req.params.id);
  if (!doc || posterEmail !== doc.posterEmail) return res.status(401).json({ success: false });

  doc.photos = [];
  await doc.save();
  try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(photoUrl))); } catch (_) {}
  res.json({ success: true, photos: [] });
});

// Admin: get all
router.get("/admin/all", async (req, res) => {
  const list = await ECI.find({}).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Admin edit
router.patch("/:id/admin-edit", async (req, res) => {
  const doc = await ECI.findByIdAndUpdate(req.params.id, { ...req.body, updatedAt: new Date() }, { new: true });
  res.json({ success: true, post: doc });
});

// Get single
router.get("/:id", async (req, res) => {
  const doc = await ECI.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  res.json({ success: true, data: doc });
});

export default router;