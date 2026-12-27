// Run from the Toeic repository root. Uses synthetic data and no network.
// Compare the original scan to the production index. Excludes React rendering and the API.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
const require = createRequire(resolve('package.json'))
const jiti = require('jiti').createJiti(resolve('package.json'))
const { resolveExamProgressStatus } = await jiti.import('./src/utils/progressStatusHelpers.ts')
const { indexProgress } = await jiti.import('./src/utils/classProgressMatrix.ts')
const attempts = Array.from({length: 3}, (_,i) => new Date(1760000000000 + i * 86400000).toISOString())
function fixture(size,count) {
  const students=Array.from({length:size}, (_,i)=>'student-'+i)
  const tasks=Array.from({length:count}, (_,i)=>'exam-'+i)
  const rows=[]
  for (const [i,task] of tasks.entries()) for(const [j,student] of students.entries()) {
    if ((i+j)%5===0) continue
    for (let k=0;k<1+((i+j)%3);k++) rows.push({
      id:String(rows.length),assignment_id:task,student_id:student,submitted_at:attempts[k],
      status:['submitted','needs_redo','reviewed'][(j+k)%3],score_correct:(i+j+k)%11,score_total:10
    })
  }
  // A tied latest timestamp, missing attempts and a non-chronological row order.
  rows.push({...rows[0],id:'tie',score_correct:21,score_total:25})
  rows.reverse()
  return {students,tasks,rows}
}
function scan(rows){
  return (task,student)=>rows.filter(s=>s.assignment_id===task && s.student_id===student)
    .sort((x,y)=>y.submitted_at.localeCompare(x.submitted_at))[0]
}
function indexed(rows) {
  return indexProgress(rows, row => row.assignment_id, row => row.submitted_at)
}
function compute(f,makeLookup){
  const latest=makeLookup(f.rows)
  const out=[]
  for(const task of f.tasks) for(const student of f.students){
    const s=latest(task,student)
    out.push([s?.id,resolveExamProgressStatus(s,null),s ? s.score_correct+'/'+s.score_total : ''])
  }
  return out
}
function median(samples){return samples.sort((a,b)=>a-b)[Math.floor(samples.length/2)]}
for(const [size,count] of [[25,20],[50,100],[100,100]]) {
  const f=fixture(size,count)
  const reference=compute(f,scan)
  assert.deepEqual(compute(f,indexed),reference)
  const times=[[],[]]
  for(let run=0;run<9;run++){
    for(const which of (run%2?[1,0]:[0,1])){
      const start=performance.now()
      const out=compute(f,which?indexed:scan)
      const ms=performance.now()-start
      assert.deepEqual(out,reference)
      times[which].push(ms)
    }
  }
  const [before,after]=times.map(median)
  console.log(JSON.stringify({students:size,exams:count,records:f.rows.length,cells:reference.length,
    medianScanMs:+before.toFixed(3),medianIndexMs:+after.toFixed(3),speedup:+(before/after).toFixed(1),identical:true}))
}
