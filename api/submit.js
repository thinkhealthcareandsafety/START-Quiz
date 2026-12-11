const QUIZ = require('../lib/_quiz');
const db = require('../lib/_db');
const {randomUUID} = require('node:crypto');
module.exports = async (req,res) => {
 res.setHeader('Cache-Control','no-store');
 if(req.method !== 'POST') return res.status(405).end();
 try {
 const body=req.body || {}, name=typeof body.name==='string'?body.name.normalize('NFKC').trim().replace(/\s+/g,' '):'';
 if(name.length>60 || !/^[\p{L}\p{M}.'’-]+( [\p{L}\p{M}.'’-]+)+$/u.test(name)) return res.status(400).json({error:'Enter your first and last name.'});
 const id=name.toLowerCase(), taken={error:'This name has already submitted.'};
 if(body.check===true){
 if(await db('HEXISTS',db.KEY,id)) return res.status(409).json(taken);
 const token=randomUUID(); await db('SET',db.KEY+':attempt:'+token,JSON.stringify({id,started:Date.now()}),'EX',86400);
 return res.status(200).json({token});
 }
 const ans=body.answers, token=body.token;
 if(!Array.isArray(ans)||ans.length!==QUIZ.length||!ans.every(x=>Number.isInteger(x)&&x>=0&&x<4)||typeof token!=='string'||! /^[a-f0-9-]{36}$/.test(token)) return res.status(400).json({error:'Invalid or incomplete attempt.'});
 const existing=await db('HGET',db.KEY,id);
 const publicResult=r=>({score:r.score,total:QUIZ.length,rounds:r.rounds,passed:r.passed});
 if(existing){const r=JSON.parse(existing);return r.token===token?res.status(200).json(publicResult(r)):res.status(409).json(taken);}
 const raw=await db('GET',db.KEY+':attempt:'+token), attempt=raw&&JSON.parse(raw);
 if(!attempt||attempt.id!==id) return res.status(400).json({error:'Attempt expired. Restart the quiz.'});
 const rounds=[0,0,0,0]; QUIZ.forEach((q,i)=>{if(ans[i]===q.a)rounds[Math.floor(i/5)]++;});
 const score=rounds.reduce((a,b)=>a+b,0), record={name,score,rounds,passed:score>=15&&rounds[2]>=4,seconds:Math.max(0,Math.round((Date.now()-attempt.started)/1000)),at:new Date().toISOString(),token};
 if(!await db('HSETNX',db.KEY,id,JSON.stringify(record))){const r=JSON.parse(await db('HGET',db.KEY,id));return r.token===token?res.status(200).json(publicResult(r)):res.status(409).json(taken);}
 return res.status(200).json(publicResult(record));
 }catch(e){console.error('Submission failed',e.message);return res.status(503).json({error:'Could not save. Please try again.'});}
};
