import { Router } from "express";
import { commandContext } from "@/lib/command";
import { asyncHandler } from "@/lib/http";
import { authenticate, requireStaff } from "@/middleware/auth";
import { idParam } from "@/modules/auth/schemas";
import { saveTaxonomy, deleteTaxonomy } from "./commands";
import { listTaxonomy, Taxonomy } from "./queries";

export function taxonomyRouter(kind: Taxonomy) {
  const router = Router();
  router.get("/", asyncHandler(async (req, res) => res.json({ data: await listTaxonomy(kind) })));
  router.use(authenticate, requireStaff);
  router.post("/", asyncHandler(async (req, res) =>
    res.status(201).json({ data: await saveTaxonomy(req.auth!, kind, req.body, commandContext(req)) }),
  ));
  router.put("/:id", asyncHandler(async (req, res) =>
    res.json({ data: await saveTaxonomy(req.auth!, kind, req.body, commandContext(req), idParam.parse(req.params.id)) }),
  ));
  router.delete("/:id", asyncHandler(async (req, res) =>
    res.json(await deleteTaxonomy(req.auth!, kind, idParam.parse(req.params.id), commandContext(req))),
  ));
  return router;
}
