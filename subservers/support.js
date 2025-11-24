import express from "express";
const router = express.Router();

router.get("/data", (req, res) => {
  res.json({ message: "Support backend working" });
});

export default router;
