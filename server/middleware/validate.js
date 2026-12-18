'use strict';

function formatZodIssues(issues = []) {
  return issues.map((issue) => ({
    path: Array.isArray(issue.path) ? issue.path.join('.') : '',
    message: issue.message
  }));
}

function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Datos de entrada inválidos.',
        details: formatZodIssues(parsed.error.issues)
      });
    }
    req.body = parsed.data;
    return next();
  };
}

function validateQuery(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Parámetros de consulta inválidos.',
        details: formatZodIssues(parsed.error.issues)
      });
    }
    req.validatedQuery = parsed.data;
    return next();
  };
}

module.exports = {
  validateBody,
  validateQuery
};
