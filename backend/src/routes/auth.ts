import { Router } from "express";
import { register, login, googleAuth, me } from "@/controllers/authController";
import { authenticate } from "@/middleware/auth";

const router = Router();

router.post("/register", register);
router.post("/login", login);
router.post("/google", googleAuth);
router.get("/me", authenticate, me);

export default router;
