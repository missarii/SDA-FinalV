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
const SupportSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  name: String,
  location: String,
  email: String,
  phone: String,
  ndis: String, // "yes" or "no"
  languages: [String],
  specialities: [String],
  availStart: Date,
  availEnd: Date,
  avatar: String, // stored as /uploads/filename
  photos: [String], // additional photos after approval
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  interested: [
    {
      name: String,
      email: String,
      phone: String,
      note: String,
      createdAt: { type: Date, default: Date.now }
    }
  ],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
const Support = mongoose.models.Support || mongoose.model("Support", SupportSchema);

// ---------- ROUTES ----------

// health
router.get("/data", (req, res) => res.json({ message: "Support backend working" }));

// create a new post (JSON). Poster must include posterEmail in body.
router.post("/post", async (req, res) => {
  try {
    const data = req.body;
    if (!data.posterEmail) return res.status(400).json({ success: false, message: "posterEmail required" });

    const doc = await Support.create({
      posterEmail: data.posterEmail,
      name: data.name || "",
      location: data.location || "",
      email: data.email || "",
      phone: data.phone || "",
      ndis: data.ndis || "no",
      languages: data.languages || [],
      specialities: data.specialities || [],
      availStart: data.availStart ? new Date(data.availStart) : null,
      availEnd: data.availEnd ? new Date(data.availEnd) : null,
      avatar: data.avatar || null,
      photos: []
    });

    res.json({ success: true, message: "Post created (pending approval)", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// upload avatar for a post (initial)
router.post("/:id/avatar", upload.single("avatar"), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Support.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    if (req.file) {
      doc.avatar = `/uploads/${req.file.filename}`;
      doc.updatedAt = new Date();
      await doc.save();
    }

    res.json({ success: true, message: "Avatar uploaded", avatar: doc.avatar });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Upload error" });
  }
});

// upload additional photos for a post
router.post("/:id/photo", upload.array("photos", 6), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Support.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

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
    const list = await Support.find({ status: "pending" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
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

// get posts by poster email
router.get("/mine", async (req, res) => {
  try {
    const { email } = req.query;
    if (!email) return res.status(400).json({ success: false, message: "email query required" });
    const list = await Support.find({ posterEmail: email }).sort({ createdAt: -1 });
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
    const doc = await Support.findById(id);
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
        subject: "Your support coordinator post was approved",
        text: `Your listing "${doc.name || "untitled"}" has been approved and is now public.`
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
    const doc = await Support.findById(id);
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
        subject: "Your support coordinator post was rejected",
        text: `Your listing "${doc.name || "untitled"}" has been rejected. Note from admin: ${doc.rejectionNote}`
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
    const doc = await Support.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    if (!body.posterEmail || body.posterEmail !== doc.posterEmail) {
      return res.status(401).json({ success: false, message: "posterEmail mismatch" });
    }

    // allow edit only if it's the poster
    const allowed = [
      "name","location","email","phone","ndis","languages","specialities","availStart","availEnd"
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
    const doc = await Support.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    
    // Allow deletion if poster or admin
    if (!isAdmin && (!posterEmail || doc.posterEmail !== posterEmail)) {
      return res.status(401).json({ success: false, message: "unauthorized" });
    }

    // remove photo files
    for (const p of [doc.avatar, ...(doc.photos || [])]) {
      if (p) {
        const filename = path.basename(p);
        const full = path.join(UPLOAD_DIR, filename);
        try { await fs.unlink(full); } catch (_) {}
      }
    }
    await Support.findByIdAndDelete(id);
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
    
    const doc = await Support.findById(id);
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
    const doc = await Support.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    // Admin can edit any field
    const allowed = [
      "name","location","email","phone","ndis","languages","specialities","availStart","availEnd","status","rejectionNote"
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
    const doc = await Support.findById(id);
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
    const list = await Support.find({}).sort({ createdAt: -1 });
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
    const { name, email, phone, note } = req.body;
    if (!name || (!email && !phone)) return res.status(400).json({ success: false, message: "Provide name and email or phone" });

    const doc = await Support.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Post not found" });

    const entry = { name, email, phone, note };
    doc.interested.push(entry);
    await doc.save();

    // notify poster by email (best-effort)
    try {
      const mailText = `Someone is interested in your support coordinator listing "${doc.name || "untitled"}"\n\nName: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nNote: ${note || ""}`;
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: `Interest in your support coordinator listing "${doc.name || "untitled"}"`,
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
    const doc = await Support.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

export default router;
