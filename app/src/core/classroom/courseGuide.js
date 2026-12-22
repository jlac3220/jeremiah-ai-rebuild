// Learner-facing names belong to the lesson, even when several standards
// contribute to it. Keep the standards and their identifiers intact.
const courses = {
  OG: [
    ['God Reveals Himself', [
      ['OG.1', 'One God: The Confession Through Scripture', 'Mark 12:29'],
      ['OG.2', 'The Nature of God', 'John 4:24'],
      ['OG.3', 'Creation, Covenant, and Judgment', 'Genesis 9:13'],
      ['OG.4', 'God’s Presence at Sinai and in the Tabernacle', 'Exodus 40:35'],
      ['OG.5', 'The Names and Titles of God', 'Matthew 1:21'],
      ['OG.6', 'God’s Promise Through the Prophets', 'Micah 5:2'],
    ]],
    ['The Identity of Jesus', [
      ['OG.7', 'God Revealed in Jesus Christ', 'John 14:9'],
      ['OG.8', 'God Became Flesh', 'Luke 1:35'],
      ['OG.9', 'Father, Son, and Holy Spirit', 'Matthew 28:19'],
      ['OG.10', 'Jesus as God and Man', 'Matthew 26:39'],
    ]],
    ['The Spirit and the Apostles', [
      ['OG.11', 'The Spirit of the One God', 'Genesis 1:2'],
      ['OG.12', 'Pentecost and the Name of Jesus', 'Acts 2:38'],
      ['OG.13', 'The Apostles’ Witness to Jesus', 'Acts 4:12'],
    ]],
    ['Defending the Faith', [
      ['OG.14', 'How the Doctrine of the Trinity Developed', 'Acts 20:31'],
      ['OG.15', 'Explaining and Defending One God', 'Acts 17:11'],
    ]],
  ],
  NB: [
    ['The Promise of Salvation', [
      ['NB.1', 'Why We Need the New Birth', 'Genesis 3:24'],
      ['NB.2', 'God’s Promise of Salvation', 'Exodus 12:13'],
      ['NB.3', 'The Gospel and the New Birth', 'Matthew 28:6'],
    ]],
    ['Responding to the Gospel', [
      ['NB.4', 'Repentance and Turning to God', 'Acts 17:30'],
      ['NB.5', 'Water Baptism in Jesus’ Name', 'Acts 8:36'],
      ['NB.6', 'Born of the Spirit', 'John 3:5'],
      ['NB.7', 'The Day of Pentecost', 'Acts 2:4'],
      ['NB.8', 'The New Birth in Acts', 'Acts 9:18'],
    ]],
    ['Faith and the Spirit', [
      ['NB.9', 'Faith and Obedience', 'James 2:17'],
      ['NB.10', 'Salvation in Jesus’ Name', 'Luke 24:47'],
      ['NB.11', 'Forgiveness and Cleansing', 'Matthew 26:28'],
      ['NB.12', 'Receiving the Holy Spirit', 'Acts 10:46'],
    ]],
    ['Living the New Birth', [
      ['NB.13', 'Entering the Church', 'Acts 2:42'],
      ['NB.14', 'A Transformed Life', 'Matthew 5:16'],
      ['NB.15', 'Testing Claims About Salvation', 'Matthew 7:21'],
      ['NB.16', 'Explaining the New Birth', 'Acts 4:12'],
    ]],
  ],
};

const guide = new Map();
for (const sections of Object.values(courses)) {
  for (const [section, rows] of sections) {
    for (const [id, title, passage] of rows) {
      guide.set(id, { title, passage, section });
    }
  }
}

export function lessonTitle(content) {
  return guide.get(content.domainId)?.title || content.standardTitle;
}
export function lessonPassage(domainId) {
  return guide.get(domainId)?.passage;
}

export function courseOutline(domains, currentId) {
  const current = domains.findIndex(d => d.domain.id === currentId);
  const groups = [];
  for (const item of domains.slice(current + 1)) {
    const section = guide.get(item.domain.id)?.section;
    if (!groups.length || groups.at(-1).section !== section) {
      groups.push({ section, items: [] });
    }
    groups.at(-1).items.push(item);
  }
  if (current > 0) groups.push({ section: 'Earlier lessons', items: domains.slice(0, current) });
  return groups;
}
