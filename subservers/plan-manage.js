// subservers/plan-manage.js
import express from "express";
import mongoose from "mongoose";
import nodemailer from "nodemailer";

const router = express.Router();

// ---------- EMAIL ----------
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: { user: "onsolve.com.au@gmail.com", pass: "cgrayiylfrprbjgh" }
});

// ---------- MONGOOSE MODEL ----------
const PlanManagementSchema = new mongoose.Schema({
  posterEmail: { type: String, required: true },
  name: { type: String, required: true },
  businessName: { type: String, required: true },
  serviceArea: { type: String, required: true },
  registrationNumber: { type: String, required: true },
  contactPhone: { type: String, required: true },
  contactEmail: { type: String, required: true },
  description: { type: String, required: true },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  rejectionNote: String,
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const PlanManagement = mongoose.models.PlanManagement || mongoose.model("PlanManagement", PlanManagementSchema);

// ---------- ROUTES ----------
router.get("/data", (req, res) => res.json({ message: "Plan Management backend ready" }));

// Create post
router.post("/post", async (req, res) => {
  try {
    const data = req.body;
    const required = ["posterEmail", "name", "businessName", "serviceArea", "registrationNumber", "contactPhone", "contactEmail", "description"];
    for (const field of required) {
      if (!data[field]) return res.status(400).json({ success: false, message: `Missing ${field}` });
    }
    const doc = await PlanManagement.create(data);
    res.json({ success: true, post: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// Get user's own posts
router.get("/mine", async (req, res) => {
  const { email } = req.query;
  if (!email) return res.status(400).json({ success: false });
  const list = await PlanManagement.find({ posterEmail: email }).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Get single post
router.get("/:id", async (req, res) => {
  const doc = await PlanManagement.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  res.json({ success: true, data: doc });
});

// Update post (user)
router.patch("/:id", async (req, res) => {
  const doc = await PlanManagement.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail) return res.status(401).json({ success: false });

  Object.assign(doc, req.body);
  if (doc.status === "rejected") doc.status = "pending"; // re-submit for approval
  doc.updatedAt = new Date();
  await doc.save();
  res.json({ success: true, post: doc });
});

// Delete post
router.delete("/:id", async (req, res) => {
  const doc = await PlanManagement.findById(req.params.id);
  if (!doc) return res.status(404).json({ success: false });
  if (req.body.posterEmail !== doc.posterEmail && !req.body.adminOverride)
    return res.status(401).json({ success: false });

  await PlanManagement.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

// Admin: Get all
router.get("/admin/all", async (req, res) => {
  const list = await PlanManagement.find({}).sort({ createdAt: -1 });
  res.json({ success: true, data: list });
});

// Admin: Approve
router.patch("/:id/approve", async (req, res) => {
  const doc = await PlanManagement.findByIdAndUpdate(req.params.id, { status: "approved", rejectionNote: null }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your Plan Management Service is LIVE!",
      text: `Great news! "${doc.businessName}" has been approved and is now visible publicly on the platform.`
    });
  } catch (e) { console.log("Email failed:", e); }

  res.json({ success: true });
});

// Admin: Reject
router.patch("/:id/reject", async (req, res) => {
  const { note } = req.body;
  const doc = await PlanManagement.findByIdAndUpdate(req.params.id, {
    status: "rejected",
    rejectionNote: note || "No reason provided"
  }, { new: true });
  if (!doc) return res.status(404).json({ success: false });

  try {
    await transporter.sendMail({
      from: "onsolve.com.au@gmail.com",
      to: doc.posterEmail,
      subject: "Your Plan Management Post Was Rejected",
      text: `Reason: ${note || "No reason provided"}`
    });
  } catch (e) {}

  res.json({ success: true });
});

export default router;