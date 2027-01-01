import {canSubmit,validReply,validMessage} from '../lib/ideas/rules.ts'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
const id=randomUUID(),other=randomUUID(),clients=[{id,is_demo:false}]
assert(canSubmit('client_user',id,clients))
assert(!canSubmit('client_user',other,clients))
assert(!canSubmit('client_user',id,[{id,is_demo:true}]))
assert(!canSubmit('agency_admin',id,clients))
assert(!validReply('client_user','done','OK',1))
assert(validReply('agency_admin','working','OK',1))
for(const status of ['constructor','received','published']) assert(!validReply('agency_admin',status,'OK',1))
assert(!validMessage('   '))
assert(!validMessage('a'.repeat(1501)))
assert(!validReply('agency_admin','done','OK',-1))
console.log('Ideas OK')
