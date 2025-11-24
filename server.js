// server.js
import express from "express";
import mongoose from "mongoose";
import bodyParser from "body-parser";
import cors from "cors";
import bcrypt from "bcrypt";
import nodemailer from "nodemailer";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import path from "path";

import accommodationRoutes from "./subservers/accommodation.js";
import supportRoutes from "./subservers/support.js"; // keep as you had
import therapyRoutes from "./subservers/therapy.js";
import employmentRoutes from "./subservers/employment.js";
import socialRoutes from "./subservers/social.js";

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(cookieParser());
app.use(express.static("public"));

// ----------------- DB -----------------
mongoose.connect("mongodb+srv://missari:missari123@cluster0.2uqs2.mongodb.net/sda_revamp")
.then(() => console.log("MongoDB Connected"))
.catch(err => console.log(err));

// ----------------- MODEL -----------------
const UserSchema = new mongoose.Schema({
  email: String,
  password: String
});
const User = mongoose.model("User", UserSchema);

// ----------------- EMAIL OTP -----------------
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: "orangecoreteam@gmail.com",
    pass: "apmdxhyeqozxtmsv"
  }
});

let OTP_STORE = {};

// ----------------- SEND OTP -----------------
app.post("/send-otp", async (req, res) => {
  const { email } = req.body;
  const otp = Math.floor(100000 + Math.random() * 900000);

  OTP_STORE[email] = otp;

  await transporter.sendMail({
    from: "orangecoreteam@gmail.com",
    to: email,
    subject: "Your OTP",
    text: `Your OTP is ${otp}`
  });

  res.json({ success: true, message: "OTP sent!" });
});

// ----------------- SIGNUP -----------------
app.post("/signup", async (req, res) => {
  const { email, otp, password } = req.body;

  if (OTP_STORE[email] != otp) {
    return res.json({ success: false, message: "Invalid OTP" });
  }

  const hashed = await bcrypt.hash(password, 10);
  await User.create({ email, password: hashed });

  delete OTP_STORE[email];

  res.json({ success: true, message: "Signup Success" });
});

// ----------------- LOGIN -----------------
app.post("/login", async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email });
  if (!user) return res.json({ success: false, message: "User not found" });

  const match = await bcrypt.compare(password, user.password);
  if (!match) return res.json({ success: false, message: "Wrong password" });

  res.json({ success: true, message: "Login Success" });
});

// ----------------- SUBSERVERS -----------------
app.use("/accommodation", accommodationRoutes);
app.use("/support", supportRoutes);
app.use("/therapy", therapyRoutes);
app.use("/employment", employmentRoutes);
app.use("/social", socialRoutes);

// ----------------- START -----------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server started on ${PORT}`));
