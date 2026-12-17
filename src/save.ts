// "Save this page": the page as it was when it loaded, before any status or video was added to it,
// downloaded as a file that opens from disk. Nothing is fetched. This module must be imported before
// view.ts so the snapshot is taken before the page changes.
import { $ } from './dom.ts';

const pristine = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;

$('save').onclick = () => {
  const url = URL.createObjectURL(new Blob([pristine], { type: 'text/html' }));
  const a = document.createElement('a');
  a.href = url; a.download = 'window-stream.html';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
