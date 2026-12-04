const annotationDraftService = require("../services/annotationDraftService");
const { annotationDraftSchema } = require("../validation/annotationDraftSchemas");
const { validate } = require("../validation/validate");
const { toAnnotationDraftDto } = require("../dto/annotationDraftDto");

async function draftAnnotation(req, res) {
  const query = validate(annotationDraftSchema, req.body);

  const outcome = await annotationDraftService.draftAnnotation(req.userId, query);
  res.json(toAnnotationDraftDto(outcome));
}

module.exports = { draftAnnotation };
