import {test} from 'node:test'
import assert from 'node:assert/strict'
import {handMetrics} from '../src/hand-pose.js'

// Synthetic tracking frames with fixed bone lengths and independent finger
// flexion. Distances are in millimetres before camera projection.
function sample(angles, {pinch = 1, yaw = 0, pitch = 0, width = 640, height = 480, scale = 1,
                         world = true, occludeThumb = false, category} = {}) {
  const hand = Array.from({length: 21}, () => [0, 0, 0])
  for (let i = 0; i < 4; i++) {
    const tip = 8 + 4 * i
    const x = -36 + 24 * i
    const a = angles[i] * Math.PI / 180
    hand[tip - 3] = [x, -95, 0]
    hand[tip - 2] = [x, -133, 0]
    hand[tip - 1] = [x, -133 - Math.cos(a) * 23, Math.sin(a) * 23]
    hand[tip] = [x, -133 - Math.cos(a) * 42, Math.sin(a) * 42]
  }
  hand[4] = hand[8].slice()
  hand[4][0] -= pinch * 72
  const rotated = hand.map(([x, y, z]) => ({
    x: x * Math.cos(yaw) - z * Math.sin(yaw), y,
    z: x * Math.sin(yaw) + z * Math.cos(yaw)
  }))
  const tilted=rotated.map(({x,y,z})=>({x,y:y*Math.cos(pitch)-z*Math.sin(pitch),z:y*Math.sin(pitch)+z*Math.cos(pitch)}))
  const points = tilted.map(({x, y, z}) => ({
    x: .5 + scale * x / width, y: .75 + scale * y / height, z: scale * z / width
  }))
  if (occludeThumb) points[4] = points[8]
  return handMetrics(category, points, world ? tilted : undefined, width, height)
}

test('the preview and controls share mirrored, normalized coordinates for all fingertips', () => {
  const s = sample([0, 0, 0, 0])
  assert.equal(s.tips.length, 5)
  assert.deepEqual(s.tips[1], [s.x, s.y])
  assert.deepEqual(s.tips[0], [s.thumbX, s.thumbY])
  assert.equal(s.x, .5 + 36 / 640)
  assert.equal(s.y, .75 - 175 / 480)
  assert.ok(s.thumbX > s.x)
  assert.equal(s.tips[4][0], .5 - 36 / 640)
  assert.equal(handMetrics(undefined, [], undefined, 640, 480), null)
  assert.equal(handMetrics(undefined, Array(21).fill({x:.25,y:.5}), undefined, 640, 480), null)
})

test('openness follows progressive flexion even when the gesture classifier lags', () => {
  const category = {categoryName:'Open_Palm', score:.8}
  const opening = [160, 120, 103, 90, 75, 50, 20, 0].map(a => sample(Array(4).fill(a), {category}))
  assert.ok(opening.every(s => s.pose === 'Open_Palm' && !s.point && !s.grip))
  const values = opening.map(s => s.openness)
  assert.equal(values[0], 0)
  assert.ok(values[3] > .25 && values[3] < .65)
  assert.ok(values.at(-1) > .95)
  for (let i = 1; i < values.length; i++) assert.ok(values[i] > values[i-1])
})

test('one extended finger, a V, a pinch and a fist stay distinct from opening a hand', () => {
  const one = sample([20, 155, 145, 160])
  assert.equal(one.pose, '')
  assert.equal(one.point, true)
  assert.equal(one.openness, 0)
  const two = sample([20, 15, 145, 160])
  assert.equal(two.ambiguous, true)
  assert.equal(one.ambiguous, false)
  assert.equal(two.openness, 0)
  assert.ok(!two.point && !two.grip)
  const pinch = sample([90, 155, 145, 160], {pinch:.2})
  const fist = sample([150, 155, 145, 160], {pinch:.2})
  assert.ok(Math.abs(pinch.pinch - fist.pinch) < 1e-6)
  assert.ok(pinch.grip && !pinch.point)
  assert.ok(!fist.grip && !fist.point)
  assert.equal(fist.pose, 'Closed_Fist')
})

test('overlapping tips in the preview do not imply a pinch when world depth separates them', () => {
  const s = sample([83, 150, 150, 150], {pinch:.74, yaw:1.24, occludeThumb:true})
  assert.equal(s.thumbX, s.x)
  assert.equal(s.thumbY, s.y)
  assert.ok(Math.abs(s.pinch - .74) < .001)
})

test('pinch stays in palm widths across camera orientation, distance and oblique views', () => {
  for (const pinch of [0, .18, .48, 1, 1.2]) {
    for (const settings of [{}, {width:480,height:640,yaw:1.3,scale:1.6}, {world:false,yaw:1,scale:.6}]) {
      const s = sample([83, 155, 155, 155], {pinch,...settings})
      assert.ok(Math.abs(s.pinch - pinch) < 1e-6)
      assert.ok(s.grip && !s.point)
    }
  }
})

test('AR whole-palm features respond independently to distance, yaw, pitch and finger spread',()=>{
 const base=sample([0,0,0,0]),near=sample([0,0,0,0],{scale:1.4})
 assert.ok(Math.abs(near.palmSpan/base.palmSpan-1.4)<.01)
 assert.ok(Math.abs(near.fingerSpread-base.fingerSpread)<.01)
 const yawed=sample([0,0,0,0],{yaw:.45}),pitched=sample([0,0,0,0],{pitch:.40})
 assert.ok(Math.abs(yawed.palmYaw-base.palmYaw)>.40)
 assert.ok(Math.abs(pitched.palmPitch-base.palmPitch)>.35)
 const curled=sample([65,65,65,65])
 assert.ok(curled.fingerSpread<base.fingerSpread)
})
