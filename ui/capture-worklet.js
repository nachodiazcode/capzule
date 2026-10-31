import './capture-core.js';
class CapzuleCaptureProcessor extends AudioWorkletProcessor{
 constructor(options){super();this.engine=new globalThis.CapzuleCapture.Processor(options.processorOptions.model,2)}
 process(inputs,outputs){const input=inputs[0],output=outputs[0];for(let c=0;c<output.length;c++){const source=input[c]||input[0];for(let i=0;i<output[c].length;i++)output[c][i]=this.engine.sample(source?source[i]:0,c)}return true;}
}
registerProcessor('capzule-capture',CapzuleCaptureProcessor);
