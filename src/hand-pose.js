const clamp = x => Math.max(0, Math.min(1, x))
const fingers = [8, 12, 16, 20]

// Use the angle at the proximal joint and the fingertip's reach together.
// A straight finger pointed across the palm can have a short reach, so
// neither signal alone is sufficient to decide whether the finger is curled.
function fingerState(points, tip) {
  const [base, joint, end] = [points[tip - 3], points[tip - 2], points[tip]]
  const ax = joint.x - base.x, ay = joint.y - base.y, az = joint.z - base.z
  const bx = end.x - joint.x, by = end.y - joint.y, bz = end.z - joint.z
  const direction = (ax * bx + ay * by + az * bz) /
    Math.max(1e-12, Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz))
  const wrist = points[0]
  const reachFromWrist = p => Math.hypot(p.x - wrist.x, p.y - wrist.y, p.z - wrist.z)
  const reach = reachFromWrist(end) / Math.max(1e-6, reachFromWrist(joint))
  const extension = .55 * clamp((direction + .52) / 1.36) + .45 * clamp((reach - .85) / .48)
  return { direction, reach, extension }
}

function classify(category, states) {
  if (category?.score >= .6 && category.categoryName !== 'None') return category.categoryName
  if (states?.every(f => f.direction > .7 && f.reach > 1.15)) return 'Open_Palm'
  if (states?.every(f => f.direction < .28 && f.reach < 1.06)) return 'Closed_Fist'
  return ''
}

// Keep the original pose-only entry point for callers with world landmarks.
export function handPose(category, points) {
  return classify(category, points?.length === 21 ? fingers.map(i => fingerState(points, i)) : null)
}

export function handMetrics(category, points, world, width, height) {
  if (points?.length !== 21 || !(width > 0 && height > 0)) return null
  // MediaPipe's normalized depth uses the x scale. Include depth in the
  // palm width so a sideways hand doesn't make the zoom factor explode.
  const pixels = points.map(p => ({x:p.x * width, y:p.y * height, z:(p.z ?? 0) * width}))
  const distance = (coords, i, j) => {
    const a = coords[i], b = coords[j]
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
  }
  const widthOf = coords => Math.max(distance(coords, 5, 17), .55 * distance(coords, 0, 9))
  const palm = widthOf(pixels)
  if (!(palm >= 1)) return null
  // Use the same 3D reconstruction for flexion and pinch. With a tilted
  // palm the projected thumb can overlap the index even when they are apart.
  const joints = world?.length === 21 && widthOf(world) > 1e-6 ? world : pixels
  const states = fingers.map(i => fingerState(joints, i))
  const [index, ...rest] = states.map(f => f.extension)
  const folded = Math.max(...rest) < .55
  const point = folded && index > .72
  // A fist also puts thumb and index close together. Require some extra
  // index extension before treating a small distance as the start of a pinch.
  const grip = folded && index > .12 && index > Math.min(...rest) + .1
  // The two least extended fingers distinguish a gradually opening hand
  // from pointing and victory. Reduce the influence of one occluded finger.
  const [low, next] = [index, ...rest].sort((a, b) => a - b)
  const openness = .25 * low + .75 * next
  const tips = [4, ...fingers].map(i => [clamp(1 - points[i].x), clamp(points[i].y)])
  const [[thumbX, thumbY], [x, y]] = tips
  // Stable palm center, independent of finger extension. Coordinates match the mirrored tips.
  const palmPoints=[0,5,9,13,17].map(i=>points[i])
  const palmX=clamp(1-palmPoints.reduce((a,p)=>a+p.x,0)/palmPoints.length)
  const palmY=clamp(palmPoints.reduce((a,p)=>a+p.y,0)/palmPoints.length)
  // Screen-relative size and full-hand geometry (AR uses these additive metrics).
  // World landmarks estimate the palm orientation more consistently than projected tips.
  const palmSpan=palm/Math.max(width,height)
  const across={x:joints[17].x-joints[5].x,y:joints[17].y-joints[5].y,z:joints[17].z-joints[5].z}
  const along={x:joints[9].x-joints[0].x,y:joints[9].y-joints[0].y,z:joints[9].z-joints[0].z}
  // Measure across-axis depth relative to the wrist direction instead of
  // multiplying by sign(across.x), which flips at an edge-on palm.
  const alongXY=Math.max(1e-6,Math.hypot(along.x,along.y))
  const acrossHorizontal=(-along.y*across.x+along.x*across.y)/alongXY
  const palmYaw=Math.atan2(across.z,acrossHorizontal)
  const palmPitch=Math.atan2(along.z,Math.max(1e-6,Math.hypot(along.x,along.y)))
  const palmRoll=Math.atan2(pixels[9].x-pixels[0].x,-(pixels[9].y-pixels[0].y))
  const mid={x:0,y:0,z:0}
  for(const i of [0,5,9,13,17])for(const k of ['x','y','z'])mid[k]+=joints[i][k]/5
  // All five fingertips participate, normalized by palm dimensions, not just index/thumb.
  const fingerSpread=[4,...fingers].reduce((sum,i)=>sum+Math.hypot(joints[i].x-mid.x,joints[i].y-mid.y,joints[i].z-mid.z),0)/(5*widthOf(joints))
  const pinch = distance(joints, 4, 8) / widthOf(joints)
  if (![pinch,openness,x,y].every(Number.isFinite)) return null
  return {
    pose: classify(category, states), x, y, thumbX, thumbY, tips, palmX,palmY,
    pinch, openness, point, grip, palmSpan, fingerSpread, palmYaw, palmPitch, palmRoll,
    landmarks:points.map(p=>[clamp(1-p.x),clamp(p.y),p.z??0]),
    ambiguous: index > .7 && rest[0] > .7 && rest[1] < .35 && rest[2] < .35
  }
}
