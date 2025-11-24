// subservers/employment.js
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

// ---------- MONGOOSE MODELS ----------

// Employer Profile Schema
const EmployerSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  name: String,
  logo: String, // stored as /uploads/filename
  registrationNumber: String,
  bio: String,
  contactEmail: String,
  contactNumber: String,
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
const Employer = mongoose.models.Employer || mongoose.model("Employer", EmployerSchema);

// Job Listing Schema
const JobSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  title: String,
  industry: String,
  employerName: String, // reference to employer
  type: { type: String, enum: ["full-time", "part-time"], default: "full-time" },
  location: String,
  mode: { type: String, enum: ["online", "physical"], default: "physical" },
  description: String,
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  interested: [
    {
      name: String,
      email: String,
      phone: String,
      resume: String, // PDF path
      message: String,
      createdAt: { type: Date, default: Date.now }
    }
  ],
  photos: [String], // stored as /uploads/filename
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});
const Job = mongoose.models.Job || mongoose.model("Job", JobSchema);

// Program Schema
const ProgramSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  name: String,
  providerName: String,
  description: String,
  video: String, // optional URL
  startDate: Date,
  startTime: String,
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
const Program = mongoose.models.Program || mongoose.model("Program", ProgramSchema);

// ---------- ROUTES ----------

// health
router.get("/data", (req, res) => res.json({ message: "Employment backend working" }));

// ---------- EMPLOYER ROUTES ----------

// create employer profile
router.post("/employer/post", async (req, res) => {
  try {
    const data = req.body;
    if (!data.posterEmail) return res.status(400).json({ success: false, message: "posterEmail required" });

    const doc = await Employer.create({
      posterEmail: data.posterEmail,
      name: data.name || "",
      registrationNumber: data.registrationNumber || "",
      bio: data.bio || "",
      contactEmail: data.contactEmail || "",
      contactNumber: data.contactNumber || "",
    });

    res.json({ success: true, message: "Employer profile created (pending approval)", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// upload logo for employer
router.post("/employer/:id/logo", upload.single("logo"), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Employer.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Employer not found" });

    if (req.file) {
      doc.logo = `/uploads/${req.file.filename}`;
      doc.updatedAt = new Date();
      await doc.save();
    }

    res.json({ success: true, message: "Logo uploaded", logo: doc.logo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Upload error" });
  }
});

// get employer profiles (public approved)
router.get("/employer/public", async (req, res) => {
  try {
    const list = await Employer.find({ status: "approved" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// get employer by id
router.get("/employer/:id", async (req, res) => {
  try {
    const doc = await Employer.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// ---------- JOB ROUTES ----------

// create job listing
router.post("/job/post", async (req, res) => {
  try {
    const data = req.body;
    if (!data.posterEmail) return res.status(400).json({ success: false, message: "posterEmail required" });

    const doc = await Job.create({
      posterEmail: data.posterEmail,
      title: data.title || "",
      industry: data.industry || "",
      employerName: data.employerName || "",
      type: data.type || "full-time",
      location: data.location || "",
      mode: data.mode || "physical",
      description: data.description || "",
    });

    res.json({ success: true, message: "Job created (pending approval)", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// upload photos for job
router.post("/job/:id/photo", upload.array("photos", 6), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Job.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Job not found" });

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

// get public jobs
router.get("/job/public", async (req, res) => {
  try {
    const { location, industry, type } = req.query;
    let query = { status: "approved" };
    if (location) query.location = new RegExp(location, "i");
    if (industry) query.industry = new RegExp(industry, "i");
    if (type) query.type = type;

    const list = await Job.find(query).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// ---------- PROGRAM ROUTES ----------

// create program
router.post("/program/post", async (req, res) => {
  try {
    const data = req.body;
    if (!data.posterEmail) return res.status(400).json({ success: false, message: "posterEmail required" });

    const doc = await Program.create({
      posterEmail: data.posterEmail,
      name: data.name || "",
      providerName: data.providerName || "",
      description: data.description || "",
      video: data.video || "",
      startDate: data.startDate ? new Date(data.startDate) : null,
      startTime: data.startTime || "",
      contactEmail: data.contactEmail || "",
      contactNumber: data.contactNumber || "",
    });

    res.json({ success: true, message: "Program created (pending approval)", post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// upload photos for program
router.post("/program/:id/photo", upload.array("photos", 6), async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Program.findById(id);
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

// get public programs
router.get("/program/public", async (req, res) => {
  try {
    const list = await Program.find({ status: "approved" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// ---------- ADMIN ROUTES ----------

// get pending employers
router.get("/employer/pending", async (req, res) => {
  try {
    const list = await Employer.find({ status: "pending" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// approve/reject employer
router.patch("/employer/:id/approve", async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Employer.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "approved";
    doc.rejectionNote = null;
    doc.updatedAt = new Date();
    await doc.save();

    // email notify
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your employer profile was approved",
        text: `Your employer profile "${doc.name || "untitled"}" has been approved.`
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

router.patch("/employer/:id/reject", async (req, res) => {
  try {
    const { id } = req.params;
    const { note } = req.body;
    const doc = await Employer.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "rejected";
    doc.rejectionNote = note || "No note provided";
    doc.updatedAt = new Date();
    await doc.save();

    // email
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your employer profile was rejected",
        text: `Your employer profile "${doc.name || "untitled"}" has been rejected. Note: ${doc.rejectionNote}`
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

// get pending jobs
router.get("/job/pending", async (req, res) => {
  try {
    const list = await Job.find({ status: "pending" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// approve/reject job
router.patch("/job/:id/approve", async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Job.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "approved";
    doc.rejectionNote = null;
    doc.updatedAt = new Date();
    await doc.save();

    // email notify
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your job listing was approved",
        text: `Your job listing "${doc.title || "untitled"}" has been approved.`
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

router.patch("/job/:id/reject", async (req, res) => {
  try {
    const { id } = req.params;
    const { note } = req.body;
    const doc = await Job.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "rejected";
    doc.rejectionNote = note || "No note provided";
    doc.updatedAt = new Date();
    await doc.save();

    // email
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your job listing was rejected",
        text: `Your job listing "${doc.title || "untitled"}" has been rejected. Note: ${doc.rejectionNote}`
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

// get pending programs
router.get("/program/pending", async (req, res) => {
  try {
    const list = await Program.find({ status: "pending" }).sort({ createdAt: -1 });
    res.json({ success: true, data: list });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// approve/reject program
router.patch("/program/:id/approve", async (req, res) => {
  try {
    const { id } = req.params;
    const doc = await Program.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "approved";
    doc.rejectionNote = null;
    doc.updatedAt = new Date();
    await doc.save();

    // email notify
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your program was approved",
        text: `Your program "${doc.name || "untitled"}" has been approved.`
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

router.patch("/program/:id/reject", async (req, res) => {
  try {
    const { id } = req.params;
    const { note } = req.body;
    const doc = await Program.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });

    doc.status = "rejected";
    doc.rejectionNote = note || "No note provided";
    doc.updatedAt = new Date();
    await doc.save();

    // email
    try {
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: "Your program was rejected",
        text: `Your program "${doc.name || "untitled"}" has been rejected. Note: ${doc.rejectionNote}`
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

// ---------- INTEREST ROUTES ----------

// express interest in job
router.post("/job/:id/interest", upload.single("resume"), async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, phone, message } = req.body;
    if (!name || (!email && !phone)) return res.status(400).json({ success: false, message: "Provide name and email or phone" });

    const doc = await Job.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Job not found" });

    const resumePath = req.file ? `/uploads/${req.file.filename}` : null;
    const entry = { name, email, phone, resume: resumePath, message };
    doc.interested.push(entry);
    await doc.save();

    // notify poster
    try {
      const mailText = `Someone applied for your job "${doc.title || "untitled"}"\n\nName: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nMessage: ${message || ""}`;
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: `Application for "${doc.title || "untitled"}"`,
        text: mailText
      });
    } catch (e) { console.warn("Email error", e.message); }

    res.json({ success: true, message: "Application submitted" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// express interest in program
router.post("/program/:id/interest", async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, phone, message } = req.body;
    if (!name || (!email && !phone)) return res.status(400).json({ success: false, message: "Provide name and email or phone" });

    const doc = await Program.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: "Program not found" });

    const entry = { name, email, phone, message };
    doc.interested.push(entry);
    await doc.save();

    // notify poster
    try {
      const mailText = `Someone is interested in your program "${doc.name || "untitled"}"\n\nName: ${name}\nEmail: ${email || "N/A"}\nPhone: ${phone || "N/A"}\nMessage: ${message || ""}`;
      await transporter.sendMail({
        from: "orangecoreteam@gmail.com",
        to: doc.posterEmail,
        subject: `Interest in program "${doc.name || "untitled"}"`,
        text: mailText
      });
    } catch (e) { console.warn("Email error", e.message); }

    res.json({ success: true, message: "Interest registered" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

// ---------- GET SINGLE ITEMS ----------

router.get("/job/:id", async (req, res) => {
  try {
    const doc = await Job.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

router.get("/program/:id", async (req, res) => {
  try {
    const doc = await Program.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: "Not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false });
  }
});

export default router;
