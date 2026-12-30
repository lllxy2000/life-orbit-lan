import test from 'node:test'
import assert from 'node:assert/strict'
import {cast,tones,haircuts} from '../cast.js'
import {careers,dreams} from '../game.mjs'
import {toEnglish} from '../english.js'
import {parseEnglishProfile} from '../english-commands.js'

const context={cast,tones,haircuts,careers,dreams,career:1,dream:2,gender:'男',look:{actor:4,skin:4,hair:2}}
const parse=text=>parseEnglishProfile(text,context)
const manager=careers.findIndex(item=>item.name==='产品经理')

test('English voice selections retain the original profile IDs and support compound phrases',()=>{
  assert.deepEqual(parse('Choose Lin Wan, long hair, career Product Manager.'),
    {changes:{gender:'女',look:{actor:0,hair:2,skin:1},career:manager}})
  assert.deepEqual(parse('Choose the second female character with long hair and deep brown skin'),
    {changes:{gender:'女',look:{actor:1,hair:2,skin:5}}})
  assert.deepEqual(parse('Jiang Yu, wheat, short hair'),{changes:{gender:'男',look:{actor:3,hair:0,skin:3}}})
  assert.deepEqual(parse('female character, career product manager'),{changes:{gender:'女',look:{actor:1,hair:0,skin:2},career:manager}})
  assert.deepEqual(parse('Dream travel the world, career one hundred and seventeen'),{changes:{career:manager,dream:120}})
  assert.deepEqual(parse('Career #117, dream number 121'),{changes:{career:manager,dream:120}})
  assert.deepEqual(parse('Random career and redraw dream'),{changes:{career:-1,dream:-1}})
  assert.deepEqual(parse('the first female character, shoulder-length hair, honey skin').changes.look,{actor:0,skin:2,hair:1})
  assert.deepEqual(parse('career twentieth'),{changes:{career:19}})
  assert.deepEqual(parse('next character').changes.look,{actor:5,hair:2,skin:0})
  assert.deepEqual(parse('previous dream').changes,{dream:1})
  assert.deepEqual(context.look,{actor:4,skin:4,hair:2})
})

test('Every English character, career and dream label selects the displayed option',()=>{
  for(const [name,,,,,actor] of cast) assert.equal(parse(toEnglish(name)).changes.look?.actor,actor,name)
  for(const [field,list] of [['career',careers],['dream',dreams]]){
    for(const [index,{name}] of list.entries()){
      assert.deepEqual(parse(field+' '+toEnglish(name)),{changes:{[field]:index}},name)
    }
  }
})

test('English controls, ambiguous options and invalid selections remain separate from game commands',()=>{
  for(const [phrase,action] of [['Open character selection','open'],['confirm character','confirm'],['cancel','cancel']]){
    assert.deepEqual(parse(phrase),{changes:{},action})
  }
  const result=parse('Career designer, dream 2')
  assert.deepEqual(result.changes,{})
  assert(result.alternatives.length>1)
  for(const {label,changes} of result.alternatives){
    assert.equal(label,toEnglish(careers[changes.career].name))
    assert.equal(changes.dream,1)
  }
  for(const phrase of ['','redraw','choose a',null,'not Lin Wan','career 121','dream zero','character 13','skin 7',
    'character 1, cancel','male Lin Wan','Lin Wan and unknown','job 1, career 2','roll dice','open microphone','confirm and start']){
    const result=parse(phrase)
    assert(result.error,phrase)
    assert.deepEqual(result.changes,{})
    assert(!result.action&&!result.alternatives)
  }
})
