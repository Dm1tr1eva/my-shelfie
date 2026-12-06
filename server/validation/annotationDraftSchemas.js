const { z } = require("zod");
const { ANNOTATION_LOCALES, ANNOTATION_SUBJECTS } = require("../constants/annotationDraft");

const annotationDraftSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    authors: z.array(z.string().trim().min(1).max(200)).min(1).max(5),
    locale: z.enum(ANNOTATION_LOCALES),
    subject: z.enum(ANNOTATION_SUBJECTS).default("book"),
    annotation: z.string().trim().min(1).max(4000).optional(),
  })
  .strict()
  .refine((data) => data.subject !== "series" || data.annotation === undefined, {
    message: "A series annotation is only written new, never continued",
    path: ["annotation"],
  });

module.exports = { annotationDraftSchema };
