import assert from "node:assert/strict"

export function checkShowcase(tag, meritsShowcase, current, media, previous, oldMedia) {
  assert.match(current.media, /^[a-z0-9-]+\.(png|mp4|webm)$/)
  assert.match(current.tag, /^v\d+\.\d+\.\d+$/)
  assert.ok(media.length > 64, "Missing or empty showcase media")
  if (current.media.endsWith(".png")) {
    assert.equal(media.subarray(0, 8).toString("hex"), "89504e470d0a1a0a")
    assert.equal(media.readUInt32BE(16), current.width)
    assert.equal(media.readUInt32BE(20), current.height)
    assert.equal(media.subarray(-8, -4).toString(), "IEND")
  } else if (current.media.endsWith(".mp4")) {
    assert.equal(media.subarray(4, 8).toString(), "ftyp")
  } else {
    assert.equal(media.subarray(0, 4).toString("hex"), "1a45dfa3")
  }

  if (meritsShowcase) {
    assert.equal(current.tag, tag, "Update the showcase for this release")
    assert.notEqual(previous?.tag, tag)
    assert.notDeepEqual(current.copy, previous?.copy, "Update the feature copy")
    assert.ok(!oldMedia || !media.equals(oldMedia), "Capture new showcase media")
  } else {
    assert.notEqual(current.tag, tag, "A maintenance release cannot feature itself")
    if (previous) {
      assert.deepEqual(current, previous, "Keep the previous feature for maintenance releases")
      assert.ok(media.equals(oldMedia), "Keep the previous capture")
    }
  }
}
