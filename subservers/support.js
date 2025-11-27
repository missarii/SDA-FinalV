// subservers/support.js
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
    const safe = `profile-${Date.now()}-${Math.random().toString(36).substr(2, 9)}${path.extname(file.originalname)}`;
    cb(null, safe);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (/image\/(jpeg|jpg|png|webp|gif)/i.test(file.mimetype)) cb(null, true);
    else cb(new Error("Only images allowed"));
  }
});

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: "onsolve.com.au@gmail.com", pass: "cgrayiylfrprbjgh" }
});

const SupportSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  name: { type: String, required: true },
  location: { type: String, required: true },
  ndisRegistered: { type: String, enum: ["Yes", "No"], required: true },
  languages: [String],
  contactPhone: { type: String, required: true },
  contactEmail: { type: String, required: true },
  specialities: { type: String, required: true },
  availability: String,
  description: { type: String, required: true },
  photo: String, // single profile photo
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const Support = mongoose.models.Support || mongoose.model("Support", SupportSchema);

// ---------- ROUTES ----------
router.get("/data", (req, res) => res.json({ message: "Support Coordination backend ready" }));

// Create post
router.post("/post", async (req, res) => {
  try {
    const data = req.body;
    const required = ["posterEmail", "name", "location", "ndisRegistered", "contactPhone", "contactEmail", "specialities", "description"];
    for (const field of required) if (!data[field]) return res.status(400).json({ success: false, message: `Missing ${field}` });
    const doc = await Support.create({ ...data, photo: null });
    res.json({ success: true, post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// Upload single profile photo
router.post("/:id/photo", upload.single("photos"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: "No file uploaded" });
    const doc = await Support.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false });

    // Delete old photo if exists
    if (doc.photo) {
      try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(doc.photo))); } catch (_) {}
    }

    doc.photo = `/uploads/${req.file.filename}`;
    doc.updatedAt = new Date();
    await doc.save();

    res.json({ success: true, photo: doc.photo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// Get user's posts
router.get("/mine", async (req, res) => {
  const { email } = req.query;
  if (!email) return res.status(400).json({ success: false });
  const list = await Support.find({ posterEmail: email }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Get single post
router.get("/:id", async (req, res) => {
  const doc = await Support.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  res.json({ success: true, data: doc });
});

// Update post
router.patch("/:id", async (req, res) => {
  const doc = await Support.findById(req.params.id);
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
  const doc = await Support.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail && !req.body.adminOverride)
    return res.status(401).json({ success: false });

  if (doc.photo) {
    try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(doc.photo))); } catch (_) {}
  }
  await Support.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

// Delete photo only
router.delete("/:id/photo", async (req, res) => {
  const { photoUrl, posterEmail } = req.body;
  const doc = await Support.findById(req.params.id);
  if (!doc || posterEmail !== doc.posterEmail) return res.status(401).json({ success: false });

  if (doc.photo === photoUrl) {
    try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(photoUrl))); } catch (_) {}
    doc.photo = null;
    await doc.save();
  }
  res.json({ success: true, photo: null });
});

// Admin: Get all
router.get("/admin/all", async (req, res) => {
  const list = await Support.find({}).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Admin: Approve
router.patch("/:id/approve", async (req, res) => {
  const doc = await Support.findByIdAndUpdate(req.params.id,"approved", { status: "approved", rejectionNote: null }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your Support Coordinator Profile is LIVE!",
      text: `Hi ${doc.name},\n\nGreat news! Your Support Coordination profile in ${doc.location} has been approved and is now visible to the public.\n\nThank you for joining Unified Support!`
    });
  } catch (e) { console.log("Email failed:", e); }

  res.json({ success: true });
});

// Admin: Reject
router.patch("/:id/reject", async (req, res) => {
  const { note } = req.body;
  const doc = await Support.findByIdAndUpdate(req.params.id, {
    status: "rejected",
    rejectionNote: note || "No reason provided"
  }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your Support Coordinator Post Was Rejected",
      text: `Reason: ${note || "No reason provided"}\n\nYou may edit and resubmit your post.`
    });
  } catch (e) {}

  res.json({ success: true });
});

// get public (approved) posts
router.get("/public", async (req, res) => {
  try {
    const list = await Support.find({ status: "approved" }).sort({ createdAt: -1 });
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

    const doc = await Support.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    const entry = { name, email, phone, message };
    doc.interested.push(entry);
    await doc.save();

    // notify poster by email (best-effort)
    try {
      const mailText = `Someone is interested in your listing "${doc.name || "untitled"}"\n\nName: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nMessage: ${message || ""}`;
      await transporter.sendMail({
        from: "onsolve.com.au@gmail.com",
        to: doc.posterEmail,
        subject: `Interest in your listing "${doc.name || "untitled"}"`,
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
