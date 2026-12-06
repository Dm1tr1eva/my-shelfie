const { z } = require("zod");
const {
  ANNOTATION_FIELDS,
  ANNOTATION_LOCALES,
  ANNOTATION_SUBJECTS,
} = require("../constants/annotationDraft");

const annotationDraftSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    authors: z.array(z.string().trim().min(1).max(200)).min(1).max(5),
    locale: z.enum(ANNOTATION_LOCALES),
    subject: z.enum(ANNOTATION_SUBJECTS).default("book"),
    fields: z
      .array(z.enum(ANNOTATION_FIELDS))
      .min(1)
      .refine((fields) => new Set(fields).size === fields.length, {
        message: "Each field can be asked for once",
      })
      .default(["annotation"]),
  })
  .strict()
  .refine(
    (data) =>
      data.subject !== "series" || (data.fields.length === 1 && data.fields[0] === "annotation"),
    { message: "A series is asked only for its annotation", path: ["fields"] },
  );

module.exports = { annotationDraftSchema };
