import { Router } from "express";
import { listUsers, updateUserRole } from "@/controllers/usersController";
import { authenticate, requireAdmin } from "@/middleware/auth";

const router = Router();

router.get("/", authenticate, requireAdmin, listUsers);
router.put("/role", authenticate, requireAdmin, updateUserRole);

export default router;
