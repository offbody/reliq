import assert from 'node:assert/strict'
import { currentCondition, infraAlerts, moveTicket, readTickets, ticketHistory } from '../src/lib/requests.ts'

const asset = {kind: 'track-circuit', identifier: '123', title: 'Er449'}
const report = {id: 1, asset, stage: 'new', current: 'good', next: 'broken', author: 'worker',
  comment: '', history: [{stage: 'new', at: 1}]}
const alert = tickets => infraAlerts(tickets).get(asset.kind)?.get('track-circuit:123')
let tickets = [report]
assert.equal(alert(tickets), undefined)
tickets = moveTicket(tickets, 1, 'active', 2)
assert.equal(alert(tickets), undefined)
tickets = moveTicket(tickets, 1, 'review', 3)
assert.equal(alert(tickets), 'review')
assert.equal(currentCondition(tickets, asset), 'good')
tickets = moveTicket(tickets, 1, 'done', 4)
assert.equal(alert(tickets), 'broken')
assert.equal(currentCondition(tickets, asset), 'broken')
assert.deepEqual(ticketHistory(tickets[0]).map(e=>e.stage), ['new','active','review','done'])
assert.deepEqual(moveTicket(tickets, 1, 'active', 5), tickets)
const repair = {...report, id:2, current:'broken', next:'good', history:undefined}
tickets = [repair, ...tickets]
assert.equal(alert(tickets), 'broken')
tickets = moveTicket(tickets, 2, 'review', 6)
assert.equal(alert(tickets), 'review')
assert.equal(alert(tickets.slice().reverse()), 'review')
assert.deepEqual(ticketHistory(tickets[0]), [{stage:'new'}, {stage:'review',at:6}])
tickets = moveTicket(tickets, 2, 'done', 7)
assert.equal(alert(tickets), undefined)
assert.equal(alert(tickets.slice().reverse()), undefined)
assert.equal(currentCondition(tickets, asset), 'good')
assert.equal(alert([{...report,stage:'done',next:'warning'}]), 'warning')
assert.equal(infraAlerts([{...report,stage:'review',sample:true}]).size, 0)
globalThis.localStorage = {getItem: () => JSON.stringify(tickets)}
assert.deepEqual(readTickets(), tickets)
console.log('Request statuses and history passed')
