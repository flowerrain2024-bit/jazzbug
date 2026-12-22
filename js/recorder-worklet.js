// Runs in the audio thread: hands the guitar signal to the page in blocks, each with the time of its first sample.
class JBRecorder extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; this.t = 0; }
  process(inputs) {
    const x = inputs[0] && inputs[0][0];
    if (!this.n) this.t = currentTime;
    if (x) this.buf.set(x, this.n); else this.buf.fill(0, this.n, this.n + 128);
    this.n += x ? x.length : 128;
    if (this.n >= this.buf.length) { this.port.postMessage({ t: this.t, x: this.buf }, [this.buf.buffer]); this.buf = new Float32Array(2048); this.n = 0; }
    return true;
  }
}
registerProcessor('jb-recorder', JBRecorder);
