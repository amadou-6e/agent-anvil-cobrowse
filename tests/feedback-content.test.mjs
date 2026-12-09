import test from 'node:test';
import assert from 'node:assert/strict';
import {feedbackContent} from '../mcp/feedback-content.mjs';
test('MCP feedback attaches sequence-labelled image blocks and keeps base64 out of text',()=>{
 const content=feedbackContent({latestSequence:3,feedback:[{sequence:2,kind:'area',note:'Here',imageStatus:'captured',image:{mimeType:'image/png',data:'YQ=='}},{sequence:3,kind:'area',imageStatus:'unavailable'}]});
 assert.equal(content.length,3);assert.ok(!content[0].text.includes('YQ=='));assert.equal(content[1].text,'Selected area for feedback sequence 2');assert.deepEqual(content[2],{type:'image',mimeType:'image/png',data:'YQ=='});assert.ok(content[0].text.includes('unavailable'));
});
