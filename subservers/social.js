// subservers/social.js
import express from "express";
import mongoose from "mongoose";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs/promises";
import nodemailer from "nodemailer";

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
    user: "orangecoreteam@gmail.com",
    pass: "apmdxhyeqozxtmsv"
  }
});

// ---------- FILE PATH HELPERS ----------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOAD_DIR = path.join(__dirname, "..", "public", "uploads");

// ensure upload dir exists
await fs.mkdir(UPLOAD_DIR, { recursive: true });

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
const SocialProgramSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  activityName: String,
  description: String,
  type: { type: String, enum: ["sports", "arts-culture", "group-programs"], default: "group-programs" },
  location: String,
  date: Date,
  time: String,
  features: [String],
  contactEmail: String,
  contactNumber: String,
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
  photos: [String], // stored as /uploads/filename
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
const SocialProgram = mongoose.models.SocialProgram || mongoose.model("SocialProgram", SocialProgramSchema);

// ---------- ROUTES ----------

// health
router.get("/data", (req, res) => res.json({ message: "Social backend working" }));

// create a new program post (JSON). Poster must include posterEmail in body.
router.post("/post", async (req, res) => {
  try {
    const data = req.body;
    if (!data.posterEmail) return res.status(400).json({ success: false, message: "posterEmail required" });

    const doc = await SocialProgram.create({
      posterEmail: data.posterEmail,
      activityName: data.activityName || "",
      description: data.description || "",
      type: data.type || "group-programs",
      location: data.location || "",
      date: data.date ? new Date(data.date) : null,
      time: data.time || "",
      features: data.features || [],
      contactEmail: data.contactEmail || "",
      contactNumber: data.contactNumber || "",
    });

    res.json({ success: true, message: "Program created (pending approval)", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// upload photos for a program
router.post("/:id/photo", upload.array("photos", 6), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Program not found" });

    const urls = (req.files || []).map(f => `/uploads/${f.filename}`);
    doc.photos.push(...urls);
    doc.updatedAt = new Date();
    await doc.save();

    res.json({ success: true, message: "Photo(s) uploaded", photos: doc.photos });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Upload error" });
  }
});

// get pending posts (admin)
router.get("/pending", async (req, res) => {
  try {
    const list = await SocialProgram.find({ status: "pending" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// get public (approved) posts
router.get("/public", async (req, res) => {
  try {
    const { location, type } = req.query;
    let query = { status: "approved" };
    if (location) query.location = new RegExp(location, "i");
    if (type) query.type = type;

    const list = await SocialProgram.find(query).sort({ date: 1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// get posts by poster email
router.get("/mine", async (req, res) => {
  try {
    const { email } = req.query;
    if (!email) return res.status(400).json({ success: false, message: "email query required" });
    const list = await SocialProgram.find({ posterEmail: email }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// approve a post (NO admin key required now)
router.patch("/:id/approve", async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "approved";
    doc.rejectionNote = null;
    doc.updatedAt = new Date();
    await doc.save();

    // optional email notify
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your social program was approved",
        text: `Your program "${doc.activityName || "untitled"}" has been approved and is now public.`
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

// reject a post with note (NO admin key required now)
router.patch("/:id/reject", async (req, res) => {
  try {
    const { id } = req.params;
    const { note } = req.body;
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "rejected";
    doc.rejectionNote = note || "No note provided";
    doc.updatedAt = new Date();
    await doc.save();

    // optional email
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your social program was rejected",
        text: `Your program "${doc.activityName || "untitled"}" has been rejected. Note from admin: ${doc.rejectionNote}`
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

// edit a post (poster can edit their own post) - send posterEmail for verification
router.patch("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body;
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    if (!body.posterEmail || body.posterEmail !== doc.posterEmail) {
      return res.status(401).json({ success: false, message: "posterEmail mismatch" });
    }

    // allow edit only if it's the poster
    const allowed = [
      "activityName","description","type","location","date","time","features","contactEmail","contactNumber"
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
router.delete("/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { posterEmail, isAdmin } = req.body;
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    
    // Allow deletion if poster or admin
    if (!isAdmin && (!posterEmail || doc.posterEmail !== posterEmail)) {
      return res.status(401).json({ success: false, message: "unauthorized" });
    }

    // remove photo files
    for (const p of doc.photos || []) {
      const filename = path.basename(p);
      const full = path.join(UPLOAD_DIR, filename);
      try { await fs.unlink(full); } catch (_) {}
    }
    await SocialProgram.findByIdAndDelete(id);
    res.json({ success: true, message: "Deleted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// delete a specific photo from a post
router.delete("/:id/photo", async (req, res) => {
  try {
    const { id } = req.params;
    const { photoUrl, posterEmail, isAdmin } = req.body;
    if (!photoUrl) return res.status(400).json({ success: false, message: "photoUrl required" });
    
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });
    
    // Allow deletion if poster or admin
    if (!isAdmin && (!posterEmail || doc.posterEmail !== posterEmail)) {
      return res.status(401).json({ success: false, message: "unauthorized" });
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
router.patch("/:id/admin-edit", async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body;
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    // Admin can edit any field
    const allowed = [
      "activityName","description","type","location","date","time","features","contactEmail","contactNumber","status","rejectionNote"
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
router.get("/:id/interested", async (req, res) => {
  try {
    const { id } = req.params;
    const { posterEmail, isAdmin } = req.query;
    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    
    // Only poster or admin can view interested users
    if (!isAdmin && (!posterEmail || doc.posterEmail !== posterEmail)) {
      return res.status(401).json({ success: false, message: "unauthorized" });
    }

    res.json({ success: true, data: doc.interested || [] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// get all posts (admin only - for management)
router.get("/admin/all", async (req, res) => {
  try {
    const list = await SocialProgram.find({}).sort({ createdAt: -1 });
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

    const doc = await SocialProgram.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    const entry = { name, email, phone, message };
    doc.interested.push(entry);
    await doc.save();

    // notify poster by email (best-effort)
    try {
      const mailText = `Someone is interested in your social program "${doc.activityName || "untitled"}"\n\nName: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nMessage: ${message || ""}`;
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: `Interest in your social program "${doc.activityName || "untitled"}"`,
        text: mailText
      });
    } catch (e) { console.warn("Email error", e.message); }

    // also send to admin
    try {
      const adminText = `New inquiry for social program "${doc.activityName || "untitled"}" by ${doc.posterEmail}\n\nInquirer: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nMessage: ${message || ""}`;
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: "orangecoreteam@gmail.com",
        subject: `New Social Program Inquiry for "${doc.activityName || "untitled"}"`,
        text: adminText
      });
    } catch (e) { console.warn("Admin email error", e.message); }

    res.json({ success: true, message: "Interest registered" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// get single post
router.get("/:id", async (req, res) => {
  try {
    const doc = await SocialProgram.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

export default router;
