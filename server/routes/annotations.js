const express = require("express");
const annotationDraftController = require("../controllers/annotationDraftController");
const { requireAuth } = require("../middleware/auth");
const { failsWith } = require("../middleware/errors");

const router = express.Router();

router.post(
  "/draft",
  requireAuth,
  failsWith("Failed to write the annotation"),
  annotationDraftController.draftAnnotation,
);

module.exports = router;
