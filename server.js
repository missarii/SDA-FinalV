// server.js (ESM - Node 20+)
import express from "express";
import mongoose from "mongoose";
import bodyParser from "body-parser";
import cors from "cors";
import bcrypt from "bcrypt";
import nodemailer from "nodemailer";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(cookieParser());
// serve static public folder
app.use(express.static(path.join(__dirname, "public")));

// ----------------- DB -----------------
const MONGO_URL = process.env.MONGO_URL || "mongodb+srv://missari:missari123@cluster0.2uqs2.mongodb.net/sda_revamp";
mongoose.connect(MONGO_URL, { autoIndex: true })
  .then(() => console.log("MongoDB Connected"))
  .catch(err => console.error("MongoDB connection error:", err));

// ----------------- MODEL -----------------
const UserSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true },
  password: String
}, { timestamps: true });
const User = mongoose.models.User || mongoose.model("User", UserSchema);

// ----------------- EMAIL OTP -----------------
// NOTE: use env vars for credentials in production
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER || "orangecoreteam@gmail.com",
    pass: process.env.EMAIL_PASS || "apmdxhyeqozxtmsv"
  }
});

let OTP_STORE = {}; // simple in-memory store (reset on restart)

// ----------------- SEND OTP -----------------
app.post("/send-otp", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ success: false, message: "Email required" });

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    OTP_STORE[email] = { otp, createdAt: Date.now() };

    await transporter.sendMail({
      from: process.env.EMAIL_USER || "orangecoreteam@gmail.com",
      to: email,
      subject: "Your OTP",
      text: `Your OTP is ${otp}. It expires in 10 minutes.`
    });

    return res.json({ success: true, message: "OTP sent!" });
  } catch (err) {
    console.error("send-otp error:", err);
    return res.status(500).json({ success: false, message: "Failed to send OTP" });
  }
});

// ----------------- SIGNUP -----------------
app.post("/signup", async (req, res) => {
  try {
    const { name, email, otp, password } = req.body;
    if (!name || !email || !otp || !password) {
      return res.status(400).json({ success: false, message: "All fields required" });
    }

    const record = OTP_STORE[email];
    if (!record || record.otp !== otp) {
      return res.json({ success: false, message: "Invalid or expired OTP" });
    }

    // optional expiry (10 minutes)
    if (Date.now() - record.createdAt > 10 * 60 * 1000) {
      delete OTP_STORE[email];
      return res.json({ success: false, message: "OTP expired" });
    }

    const hashed = await bcrypt.hash(password, 10);
    const existing = await User.findOne({ email });
    if (existing) return res.json({ success: false, message: "User already exists" });

    await User.create({ name, email, password: hashed });
    delete OTP_STORE[email];

    return res.json({ success: true, message: "Signup Success" });
  } catch (err) {
    console.error("signup error:", err);
    return res.status(500).json({ success: false, message: "Signup failed" });
  }
});

// ----------------- LOGIN -----------------
app.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ success: false, message: "Email & password required" });

    const user = await User.findOne({ email });
    if (!user) return res.json({ success: false, message: "User not found" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.json({ success: false, message: "Wrong password" });

    // NOTE: You can sign a JWT here if you want
    return res.json({ success: true, message: "Login Success", name: user.name });
  } catch (err) {
    console.error("login error:", err);
    return res.status(500).json({ success: false, message: "Login failed" });
  }
});

// ----------------- SUBSERVERS (defensive) -----------------
const subservers = ["accommodation", "support", "therapy", "employment", "social"];
for (const name of subservers) {
  try {
    // dynamic import so missing files don't crash the entire server
    const modulePath = `./subservers/${name}.js`;
    // eslint-disable-next-line no-await-in-loop
    const imported = await import(modulePath);
    const router = imported.default || imported.router || imported;
    app.use(`/${name}`, router);
    console.log(`Mounted /${name} from ${modulePath}`);
  } catch (err) {
    console.warn(`Could not load ./subservers/${name}.js — mounting placeholder. Error:`, err.message);
    // placeholder router returning 501 so the app doesn't crash
    const placeholder = express.Router();
    placeholder.all("/*", (req, res) => res.status(501).json({ error: `${name} subserver not implemented` }));
    app.use(`/${name}`, placeholder);
  }
}

// ----------------- START -----------------
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server started on ${PORT}`));
