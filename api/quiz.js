const QUIZ = require('../lib/_quiz');
module.exports = (req, res) => res.status(200).json(QUIZ.map(({ q, o, img }) => ({ q, o, img })));
