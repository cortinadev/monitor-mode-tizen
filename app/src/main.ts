// Placeholder entry point for the P0-02 build chain. P0-03 replaces it with the HDMI prototype.
// It only proves that the packaged bundle runs on the TV after the DOM is parsed.
import './ui/styles.css';

const root = document.getElementById('app');
if (!root) {
  throw new Error('Missing #app element: the script ran before the DOM was parsed.');
}

const message = document.createElement('p');
message.className = 'placeholder';
message.textContent = 'Monitor Mode: build placeholder (P0-02). No HDMI logic yet.';
root.append(message);
