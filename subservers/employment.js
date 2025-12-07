// subservers/employment.js
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs";
import nodemailer from "nodemailer";
import jsonwebtoken from "jsonwebtoken";

const router = express.Router();

// ---------- NOTE ----------
// Admin-key requirement removed so approve/reject do NOT require x-admin-key.
// If you want to secure these endpoints later, implement JWT/session auth or
// an admin login instead of a static header key.
// --------------------------

// create transporter (you may replace with env vars)
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "onsolve.com.au@gmail.com",
    pass: "cgrayiylfrprbjgh"
  }
});

// ---------- FILE PATH HELPERS ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_DIR = path.join(__dirname, "..", "public", "uploads");

// ensure upload dir exists
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ---------- MULTER ----------
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const safe = `${Date.now()}-${file.originalname.replace(/\s+/g, "-")}`;
    cb(null, safe);
  }
});
const upload = multer({ storage });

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

  photos: [String], // stored as /uploads/filename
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

// health
router.get("/data", (req, res) => res.json({ message: "Employment backend working" }));

// Middleware for authentication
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

// create a new post (JSON).
router.post("/post", authenticate, async (req, res) => {
  try {
    const data = req.body;
    const userEmail = req.user.email;

    const doc = await Employment.create({
      posterEmail: userEmail,
      employerName: data.employerName || "",
      registrationNumber: data.registrationNumber || "",
      bio: data.bio || "",
      contactPhone: data.contactPhone || "",
      contactEmail: data.contactEmail || "",
      location: data.location || "",
      postType: data.postType || "Job Listing",

      // Job fields
      jobTitle: data.jobTitle || "",
      industry: data.industry || "",
      workType: data.workType || "",
      mode: data.mode || "",
      jobDescription: data.jobDescription || "",

      // Training fields
      programName: data.programName || "",
      startDateTime: data.startDateTime || null,
      videoUrl: data.videoUrl || "",
      programDescription: data.programDescription || "",

      photos: []
    });

    res.json({ success: true, message: "Post created (pending approval)", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// upload photos for a post
router.post("/:id/photo", authenticate, upload.array("photos", 1), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    if (doc.posterEmail !== req.user.email) {
      return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    const urls = (req.files || []).map(f => `/uploads/${f.filename}`);
    doc.photos = urls; // Only one logo
    doc.updatedAt = new Date();
    await doc.save();

    res.json({ success: true, message: "Photo(s) uploaded", photos: doc.photos });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Upload error" });
  }
});

// get pending posts (admin)
router.get("/pending", authenticate, async (req, res) => {
  if (req.user.email !== "admin@onsolve.au") return res.status(403).json({ success: false, message: "Admin access required" });
  try {
    const list = await Employment.find({ status: "pending" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// get public (approved) posts with optional filters
router.get("/public", async (req, res) => {
  try {
    const { search, location, postType, industry, workType, mode } = req.query;
    let query = { status: "approved" };

    // Text search on title, employer, description
    if (search) {
      const regex = new RegExp(search, 'i');
      query.$or = [
        { jobTitle: regex },
        { programName: regex },
        { employerName: regex },
        { jobDescription: regex },
        { programDescription: regex }
      ];
    }

    // Exact match filters
    if (postType) query.postType = postType;
    if (industry) query.industry = new RegExp(industry, 'i');
    if (workType) query.workType = workType;
    if (mode) query.mode = mode;
    if (location) query.location = new RegExp(location, 'i'); // Case-insensitive for location

    const list = await Employment.find(query).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// get posts by poster email
router.get("/mine", authenticate, async (req, res) => {
  try {
    const email = req.user.email;
    const list = await Employment.find({ posterEmail: email }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// approve a post (admin only)
router.patch("/:id/approve", authenticate, async (req, res) => {
  if (req.user.email !== "admin@onsolve.au") return res.status(403).json({ success: false, message: "Admin access required" });
  try {
    const { id } = req.params;
    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "approved";
    doc.rejectionNote = null;
    doc.updatedAt = new Date();
    await doc.save();

    // optional email notify
    try {
      await transporter.sendMail({
        from: "onsolve.com.au@gmail.com",
        to: doc.posterEmail,
        subject: "Your employment listing was approved",
        text: `Your listing "${doc.jobTitle || doc.programName || "untitled"}" has been approved and is now public.`
      });
    } catch (e) {
      console.warn("Email send failed", e.message);
    }

    res.json({ success: true, message: "Approved", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// reject a post with note
router.patch("/:id/reject", authenticate, async (req, res) => {
  try {
    if (req.user.email !== "admin@onsolve.au") return res.status(403).json({ success: false, message: "Admin access required" });
    const { id } = req.params;
    const { note } = req.body;
    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "rejected";
    doc.rejectionNote = note || "No note provided";
    doc.updatedAt = new Date();
    await doc.save();

    // optional email
    try {
      await transporter.sendMail({
        from: "onsolve.com.au@gmail.com",
        to: doc.posterEmail,
        subject: "Your employment listing was rejected",
        text: `Your listing "${doc.jobTitle || doc.programName || "untitled"}" has been rejected. Note from admin: ${doc.rejectionNote}`
      });
    } catch (e) {
      console.warn("Email send failed", e.message);
    }

    res.json({ success: true, message: "Rejected", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// edit a post (poster can edit their own post)
router.patch("/:id", authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body;
    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    if (doc.posterEmail !== req.user.email) {
      return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    // allow edit only if it's the poster
    const allowed = [
      "employerName","registrationNumber","bio","contactPhone","contactEmail","location",
      "postType","jobTitle","industry","workType","mode","jobDescription",
      "programName","startDateTime","videoUrl","programDescription"
    ];
    for (const key of allowed) {
      if (body[key] !== undefined) doc[key] = body[key];
    }
    // if editing after rejection, set back to pending for re-review
    if (doc.status === "rejected") doc.status = "pending";
    doc.updatedAt = new Date();
    await doc.save();
    res.json({ success: true, message: "Updated", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// delete a post (poster or admin)
router.delete("/:id", authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    // Allow deletion if it's the poster or an admin
    if (doc.posterEmail !== req.user.email && req.user.email !== "admin@onsolve.au") {
        return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    // remove photo files
    for (const p of doc.photos || []) {
      const filename = path.basename(p);
      const full = path.join(UPLOAD_DIR, filename);
      try { await fs.unlink(full); } catch (_) {}
    }
    await Employment.findByIdAndDelete(id);
    res.json({ success: true, message: "Deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// delete a specific photo from a post
router.delete("/:id/photo", authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const { photoUrl } = req.body;
    if (!photoUrl) return res.status(400).json({ success: false, message: "photoUrl required" });

    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    // Allow deletion if it's the poster or an admin
    if (doc.posterEmail !== req.user.email && req.user.email !== "admin@onsolve.au") {
        return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    // Remove from array
    doc.photos = doc.photos.filter(p => p !== photoUrl);
    doc.updatedAt = new Date();
    await doc.save();

    // Delete physical file
    const filename = path.basename(photoUrl);
    const full = path.join(UPLOAD_DIR, filename);
    try { await fs.unlink(full); } catch (e) { console.warn("File delete failed:", e.message); }

    res.json({ success: true, message: "Photo deleted", photos: doc.photos });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// admin edit post (full edit capability)
router.patch("/:id/admin-edit", authenticate, async (req, res) => {
  try {
    if (req.user.email !== "admin@onsolve.au") return res.status(403).json({ success: false, message: "Admin access required" });
    const { id } = req.params;
    const body = req.body;
    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    // Admin can edit any field
    const allowed = [
      "employerName","registrationNumber","bio","contactPhone","contactEmail","location",
      "postType","jobTitle","industry","workType","mode","jobDescription",
      "programName","startDateTime","videoUrl","programDescription","status","rejectionNote"
    ];
    for (const key of allowed) {
      if (body[key] !== undefined) doc[key] = body[key];
    }
    doc.updatedAt = new Date();
    await doc.save();
    res.json({ success: true, message: "Updated by admin", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// get interested users for a post (poster or admin)
router.get("/:id/interested", authenticate, async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Employment.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    // Only poster or admin can view interested users
    if (doc.posterEmail !== req.user.email && req.user.email !== "admin@onsolve.au") {
        return res.status(403).json({ success: false, message: "Unauthorized" });
    }

    res.json({ success: true, data: doc.interested || [] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// get all posts (admin only - for management)
router.get("/admin/all", authenticate, async (req, res) => {
    if (req.user.email !== "admin@onsolve.au") return res.status(403).json({ success: false, message: "Admin access required" });
  try {
    const list = await Employment.find({}).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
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

// get single post
router.get("/:id", async (req, res) => {
  try {
    const doc = await Employment.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

export default router;
