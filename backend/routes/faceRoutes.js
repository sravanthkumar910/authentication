const express = require("express");
const router = express.Router();
const { registerFace, faceLogin, removeFace, getFaceStatus } = require("../controllers/faceController");
const { protect } = require("../middleware/auth");

router.post("/register", protect, registerFace);
router.post("/login", faceLogin);
router.delete("/remove", protect, removeFace);
router.get("/status", protect, getFaceStatus);

module.exports = router;
