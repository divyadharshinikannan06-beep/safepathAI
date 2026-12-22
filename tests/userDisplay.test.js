import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatCoordinates,
  getDisplayFirstName,
  getGreetingPrefix,
  getUserInitials,
} from '../src/utils/userDisplay.js'

test('getUserInitials computes initials dynamically from user name or email', () => {
  assert.equal(getUserInitials('Asha Patel', 'asha@example.com'), 'AP')
  assert.equal(getUserInitials('Divya', 'divya@example.com'), 'D')
  assert.equal(getUserInitials('  kabir   singh  mehta ', ''), 'KM')
  assert.equal(getUserInitials('', 'traveler@example.com'), 'T')
  assert.equal(getUserInitials('', ''), 'SP')
})

test('getDisplayFirstName extracts first name or email local part', () => {
  assert.equal(getDisplayFirstName('Asha Patel', 'asha@example.com'), 'Asha')
  assert.equal(getDisplayFirstName('', 'kabir@example.com'), 'kabir')
  assert.equal(getDisplayFirstName('', ''), 'Traveler')
})

test('getGreetingPrefix returns appropriate time-of-day greeting', () => {
  assert.equal(getGreetingPrefix(new Date(2026, 0, 1, 8, 0)), 'Good morning')
  assert.equal(getGreetingPrefix(new Date(2026, 0, 1, 14, 0)), 'Good afternoon')
  assert.equal(getGreetingPrefix(new Date(2026, 0, 1, 20, 0)), 'Good evening')
})

test('formatCoordinates formats latitude and longitude accurately', () => {
  assert.equal(
    formatCoordinates(12.9715987, 77.5945627),
    '12.9716° N, 77.5946° E',
  )
  assert.equal(
    formatCoordinates(-33.8688, -151.2093),
    '33.8688° S, 151.2093° W',
  )
  assert.equal(formatCoordinates(NaN, 10), '')
})
