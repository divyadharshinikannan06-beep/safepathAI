import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computeCombinedBounds,
  decodeEncodedPolyline,
  formatDistance,
  formatDuration,
} from '../src/utils/polyline.js'

test('decodeEncodedPolyline decodes Google encoded polyline strings accurately', () => {
  // Standard Google polyline test vector: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
  const points = decodeEncodedPolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')
  assert.equal(points.length, 3)
  assert.ok(Math.abs(points[0].lat - 38.5) < 1e-5)
  assert.ok(Math.abs(points[0].lng - -120.2) < 1e-5)
  assert.ok(Math.abs(points[1].lat - 40.7) < 1e-5)
  assert.ok(Math.abs(points[1].lng - -120.95) < 1e-5)
  assert.ok(Math.abs(points[2].lat - 43.252) < 1e-5)
  assert.ok(Math.abs(points[2].lng - -126.453) < 1e-5)

  assert.deepEqual(decodeEncodedPolyline(''), [])
})

test('formatDistance and formatDuration format route metrics cleanly', () => {
  assert.equal(formatDistance(850), '850 m')
  assert.equal(formatDistance(5240), '5.2 km')
  assert.equal(formatDistance(124500), '125 km')
  assert.equal(formatDistance(null), 'Distance unavailable')

  assert.equal(formatDuration(45), '1 min')
  assert.equal(formatDuration(780), '13 min')
  assert.equal(formatDuration(4500), '1 hr 15 min')
  assert.equal(formatDuration(7200), '2 hr')
  assert.equal(formatDuration(undefined), 'Duration unavailable')
})

test('computeCombinedBounds computes bounding box across routes and extra points', () => {
  const bounds = computeCombinedBounds(
    [
      {
        encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
      },
    ],
    [{ lat: 37.0, lng: -119.0 }],
  )

  assert.ok(bounds)
  assert.ok(Math.abs(bounds.south - 37.0) < 1e-5)
  assert.ok(Math.abs(bounds.north - 43.252) < 1e-5)
  assert.ok(Math.abs(bounds.west - -126.453) < 1e-5)
  assert.ok(Math.abs(bounds.east - -119.0) < 1e-5)
  assert.equal(computeCombinedBounds([], []), null)
})
