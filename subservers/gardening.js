// subservers/gardening.js
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs/promises";
import nodemailer from "nodemailer";

const router = express.Router();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_DIR = path.join(__dirname, "..", "public", "uploads");
await fs.mkdir(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const safe = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}-${file.originalname.replace(/\s+/g, "-")}`;
    cb(null, safe);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
  fileFilter: (_req, file, cb) => {
    if (/image\/(jpeg|jpg|png|webp|gif)/i.test(file.mimetype)) cb(null, true);
    else cb(new Error("Only images allowed"));
  }
});

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: "onsolve.com.au@gmail.com", pass: "cgrayiylfrprbjgh" }
});

const GardeningSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  providerName: { type: String, required: true },
  serviceArea: { type: String, required: true },
  contactPhone: String,
  contactEmail: String,
  type: { type: String, enum: ["General Gardening", "Landscaping", "Maintenance Plans"], required: true },
  services: [String], // e.g., Lawn Mowing, Hedge Trimming, etc.
  description: { type: String, required: true },
  testimonials: String,
  photos: [String], // Up to 6 photos
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const Gardening = mongoose.models.Gardening || mongoose.model("Gardening", GardeningSchema);

// ---------- ROUTES ----------
router.get("/data", (req, res) => res.json({ message: "Gardening backend ready" }));

// Create post
router.post("/post", async (req, res) => {
  try {
    const data = req.body;
    if (!data.posterEmail || !data.providerName || !data.serviceArea || !data.description) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }
    const doc = await Gardening.create({ ...data, photos: [] });
    res.json({ success: true, post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// Upload photos (max 6)
router.post("/:id/photo", upload.array("photos", 6), async (req, res) => {
  try {
    const doc = await Gardening.findById(req.params.id);
    if (!doc || !req.files?.length) return res.status(400).json({ success: false });

    const newUrls = req.files.map(f => `/uploads/${f.filename}`);
    doc.photos = [...doc.photos, ...newUrls].slice(0, 6); // enforce max 6
    doc.updatedAt = new Date();
    await doc.save();

    res.json({ success: true, photos: doc.photos });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// Get user's own posts
router.get("/mine", async (req, res) => {
  const { email } = req.query;
  if (!email) return res.status(400).json({ success: false });
  const list = await Gardening.find({ posterEmail: email }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Get single post
router.get("/:id", async (req, res) => {
  const doc = await Gardening.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  res.json({ success: true, data: doc });
});

// Update post (user)
router.patch("/:id", async (req, res) => {
  const doc = await Gardening.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail) return res.status(401).json({ success: false });

  Object.assign(doc, req.body);
  if (doc.status === "rejected") doc.status = "pending"; // re-submit
  doc.updatedAt = new Date();
  await doc.save();
  res.json({ success: true, post: doc });
});

// Delete post
router.delete("/:id", async (req, res) => {
  const doc = await Gardening.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail && !req.body.adminOverride)
    return res.status(401).json({ success: false });

  // Delete all photos
  if (doc.photos?.length) {
    for (const url of doc.photos) {
      try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(url))); } catch (_) {}
    }
  }
  await Gardening.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

// Delete single photo
router.delete("/:id/photo", async (req, res) => {
  const { photoUrl, posterEmail } = req.body;
  const doc = await Gardening.findById(req.params.id);
  if (!doc || posterEmail !== doc.posterEmail) return res.status(401).json({ success: false });

  doc.photos = doc.photos.filter(u => u !== photoUrl);
  await doc.save();
  try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(photoUrl))); } catch (_) {}
  res.json({ success: true, photos: doc.photos });
});

// Admin: Get all
router.get("/admin/all", async (req, res) => {
  const list = await Gardening.find({}).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Admin: Approve
router.patch("/:id/approve", async (req, res) => {
  const doc = await Gardening.findByIdAndUpdate(req.params.id, { status: "approved", rejectionNote: null }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your Gardening Service is LIVE!",
      text: `Great news! "${doc.providerName}" in ${doc.serviceArea} has been approved and is now visible to the public.`
    });
  } catch (e) { console.log("Email failed:", e); }

  res.json({ success: true });
});

// Admin: Reject
router.patch("/:id/reject", async (req, res) => {
  const { note } = req.body;
  const doc = await Gardening.findByIdAndUpdate(req.params.id, {
    status: "rejected",
    rejectionNote: note || "No reason provided"
  }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your Gardening Service Post Was Rejected",
      text: `Reason: ${note || "No reason provided"}`
    });
  } catch (e) {}

  res.json({ success: true });
});

// get public (approved) posts
router.get("/public", async (req, res) => {
  try {
    const list = await Gardening.find({ status: "approved" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// express interest on a post (public)
router.post("/:id/interest", async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, phone, message } = req.body;
    if (!name || (!email && !phone)) return res.status(400).json({ success: false, message: "Provide name and email or phone" });

    const doc = await Gardening.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    const entry = { name, email, phone, message };
    doc.interested.push(entry);
    await doc.save();

    // notify poster by email (best-effort)
    try {
      const mailText = `Someone is interested in your listing "${doc.providerName || "untitled"}"\n\nName: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nMessage: ${message || ""}`;
      await transporter.sendMail({
        from: "onsolve.com.au@gmail.com",
        to: doc.posterEmail,
        subject: `Interest in your listing "${doc.providerName || "untitled"}"`,
        text: mailText
      });
    } catch (e) { console.warn("Email error", e.message); }

    res.json({ success: true, message: "Interest registered" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

export default router;
