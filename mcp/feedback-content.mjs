/** Return feedback metadata followed by directly inspectable, sequence-labelled PNG crops. */
export function feedbackContent(result) {
  const notes = result.feedback || [];
  const content = [{ type: 'text', text: JSON.stringify({ ...result, feedback: notes.map(({ image, ...note }) => note) }) }];
  for (const note of notes) {
    if (note.kind !== 'area' || note.image?.mimeType !== 'image/png' || typeof note.image.data !== 'string' || note.image.data.length > 1024 * 1024 || !/^[A-Za-z0-9+/=]+$/.test(note.image.data)) continue;
    content.push({ type: 'text', text: 'Selected area for feedback sequence ' + note.sequence }, { type: 'image', data: note.image.data, mimeType: 'image/png' });
  }
  return content;
}
