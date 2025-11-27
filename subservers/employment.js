// subservers/employment.js
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs/promises";
import nodemailer from "nodemailer";
import jsonwebtoken from "jsonwebtoken";

const router = express.Router();

// ---------- AUTH MIDDLEWARE ----------
const authenticate = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];
  if (!token) return res.status(401).json({ success: false, message: "Access token required" });

  try {
    const decoded = jsonwebtoken.verify(token, process.env.JWT_SECRET || "your-secret-key-change-in-production");
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(403).json({ success: false, message: "Invalid token" });
  }
};

// ---------- FILE & MULTER ----------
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
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB
  fileFilter: (_req, file, cb) => {
    if (/image\/(jpeg|jpg|png|webp|gif)/i.test(file.mimetype)) cb(null, true);
    else cb(new Error("Only images allowed"));
  }
});

// ---------- EMAIL ----------
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: "onsolve.com.au@gmail.com", pass: "cgrayiylfrprbjgh" }
});

// ---------- MONGOOSE MODEL ----------
const EmploymentSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  employerName: { type: String, required: true },
  registrationNumber: String,
  bio: { type: String, required: true },
  contactPhone: String,
  contactEmail: String,
  location: String,
  postType: { type: String, enum: ["Job Listing", "Training Program"], required: true },

  // Job-specific
  jobTitle: String,
  industry: String,
  workType: String,
  mode: String,
  jobDescription: String,

  // Training-specific
  programName: String,
  startDateTime: Date,
  videoUrl: String,
  programDescription: String,

  photos: [String], // Only one logo expected
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  interested: [
    {
      name: String,
      email: String,
      phone: String,
      message: String,
      createdAt: { type: Date, default: Date.now }
    }
  ],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const Employment = mongoose.models.Employment || mongoose.model("Employment", EmploymentSchema);

// ---------- ROUTES ----------
router.get("/data", (req, res) => res.json({ message: "Employment backend ready" }));

// Create post
router.post("/post", authenticate, async (req, res) => {
  try {
    const data = req.body;
    data.posterEmail = req.user.email; // Override with authenticated user's email
    if (!data.employerName || !data.bio) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }
    const doc = await Employment.create({ ...data, photos: [] });
    res.json({ success: true, post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// Upload logo (max 1)
router.post("/:id/photo", authenticate, upload.array("photos", 1), async (req, res) => {
  try {
    const doc = await Employment.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });
    if (doc.posterEmail !== req.user.email) return res.status(403).json({ success: false, message: "Unauthorized" });
    if (!req.files?.length) return res.status(400).json({ success: false, message: "No file uploaded" });

    const newUrl = `/uploads/${req.files[0].filename}`;
    doc.photos = [newUrl]; // Only one logo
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
  const list = await Employment.find({ posterEmail: email }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Get single post
router.get("/:id", async (req, res) => {
  const doc = await Employment.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  res.json({ success: true, data: doc });
});

// Update post (user)
router.patch("/:id", async (req, res) => {
  const doc = await Employment.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail) return res.status(401).json({ success: false });

  Object.assign(doc, req.body);
  if (doc.status === "rejected") doc.status = "pending"; // re-submit for approval
  doc.updatedAt = new Date();
  await doc.save();
  res.json({ success: true, post: doc });
});

// Delete post
router.delete("/:id", authenticate, async (req, res) => {
  const doc = await Employment.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (doc.posterEmail !== req.user.email && req.user.email !== "admin@onsolve.au")
    return res.status(403).json({ success: false, message: "Unauthorized" });

  // Delete photo if exists
  if (doc.photos?.length) {
    try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(doc.photos[0]))); } catch (_) {}
  }
  await Employment.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

// Delete photo
router.delete("/:id/photo", authenticate, async (req, res) => {
  const { photoUrl } = req.body;
  const doc = await Employment.findById(req.params.id);
  if (!doc || doc.posterEmail !== req.user.email) return res.status(403).json({ success: false, message: "Unauthorized" });

  doc.photos = [];
  await doc.save();
  try { await fs.unlink(path.join(UPLOAD_DIR, path.basename(photoUrl))); } catch (_) {}
  res.json({ success: true, photos: [] });
});

// Admin: Get all (for approval panel)
router.get("/admin/all", async (req, res) => {
  const list = await Employment.find({}).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Admin: Approve
router.patch("/:id/approve", async (req, res) => {
  const doc = await Employment.findByIdAndUpdate(req.params.id, { status: "approved", rejectionNote: null }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: `Your ${doc.postType} is LIVE!`,
      text: `Great news! "${doc.jobTitle || doc.programName}" by ${doc.employerName} has been approved and is now visible publicly.`
    });
  } catch (e) { console.log("Email failed:", e); }

  res.json({ success: true });
});

// Admin: Reject
router.patch("/:id/reject", async (req, res) => {
  const { note } = req.body;
  const doc = await Employment.findByIdAndUpdate(req.params.id, { status: "rejected", rejectionNote: note || "No reason provided" }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your Employment/Training Post Was Rejected",
      text: `Reason: ${note || "No reason provided"}`
    });
  } catch (e) {}

  res.json({ success: true });
});

// get public (approved) posts
router.get("/public", async (req, res) => {
  try {
    const list = await Employment.find({ status: "approved" }).sort({ createdAt: -1 });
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

    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    const entry = { name, email, phone, message };
    doc.interested.push(entry);
    await doc.save();

    // notify poster by email (best-effort)
    try {
      const mailText = `Someone is interested in your listing "${doc.jobTitle || doc.programName || "untitled"}"\n\nName: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nMessage: ${message || ""}`;
      await transporter.sendMail({
        from: "onsolve.com.au@gmail.com",
        to: doc.posterEmail,
        subject: `Interest in your listing "${doc.jobTitle || doc.programName || "untitled"}"`,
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
