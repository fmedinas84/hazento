import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'
import React from 'react'
import { create, act } from 'react-test-renderer'

const require = createRequire(import.meta.url)
const source = readFileSync('apps/partners/src/Booking.tsx','utf8')
const output = {}
const pending = []
let fail = true
const rpc = async name => {
  if (name.includes('setup')) {
    if (fail) return {error:{code:'offline'}}
    return {data:[{timezone:'America/Santiago',services:[{id:'1',name:'Control'}],booking_horizon_days:30}]}
  }
  if (name === 'get_partner_available_slots') return new Promise(resolve => pending.push(resolve))
  assert.equal(name,'book_partner_slot')
  return {error:{message:'SLOT_UNAVAILABLE'}}
}
const code = ts.transpile(source,{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022})
new Function('exports','require',code)(output,n=>n==='./supabase'?{supabase:{rpc}}:n.endsWith('css')?{}:require(n))
let view
await act(async()=>{view=create(React.createElement(output.Booking,{country:'CL',slug:'qa'}))})
const buttons = () => view.root.findAllByType('button')
const click = index => act(async()=>{buttons()[index].props.onClick()})
const disabled = () => assert.equal(buttons().at(-1).props.disabled,true)
const change = value => act(async()=>{view.root.findByType('input').props.onChange({target:{value}})})
assert.equal(view.root.findByProps({role:'alert'}).type,'p')
fail=false
await click(0)
const {min,max}=view.root.findByType('input').props
assert.equal(min,new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago'}).format(new Date()))
assert.equal(Date.parse(max)-Date.parse(min),30*86400000)
const answer = (index,day) => act(async()=>{
  pending.splice(index,1)[0]({data:day?[{starts_at:day+'T12:00:00Z'}]:[]})
})
await change(min)
await answer(0,min)
await click(0)
await change('')
disabled()
await change(min)
await change(max)
disabled()
await answer(1,max)
await answer(0,null)
assert.equal(buttons().length,2)
await click(0)
await change(min)
disabled()
await answer(0,min)
await click(0)
await click(1)
await act(async()=>view.root.findByType('form').props.onSubmit({preventDefault(){}}))
disabled()
assert.equal(pending.length,1)
await answer(0,null)
assert.equal(buttons().length,1)
console.log('Booking navigation, retry, dates, race and conflict passed')
