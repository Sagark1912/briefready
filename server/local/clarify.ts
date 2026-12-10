import { z } from 'zod';
import { localConfig } from './config';
import { createLocalClient } from './client';
import { runLocalJob } from './queue';

const short=z.string().trim().min(1).max(500);
export const assistanceInput=z.object({
  task:z.enum(['interpretations','acceptance']),
  entries:z.array(z.object({id:short,text:short})).min(1).max(4),
  decisions:z.array(z.object({id:short,label:short})).max(10).default([])
});
const interpretationOutput=z.object({suggestions:z.array(z.object({
  id:short,business:short,technical:short,uncertainty:short,question:short,decisionId:short.nullable()
})).max(8)});
const testsOutput=z.object({tests:z.array(z.object({
  id:short,title:short,given:short,when:short,then:short,category:z.enum(['Normal','Invalid input','Boundary','Failure','Performance','Compatibility','Technical'])
})).max(8)});
export async function clarifyLocally(input:z.infer<typeof assistanceInput>,caller:AbortSignal) {
  return runLocalJob(caller,async()=>{
    const config=localConfig();
    const client=createLocalClient(config);
    const signal=AbortSignal.any([caller,AbortSignal.timeout(config.timeoutMs)]);
    const model=input.task==='acceptance'?config.reviewer:config.analyst;
    client.checkModel(model,await client.models(signal));
    try {
      if(input.task==='acceptance') return await client.generate(model,testsOutput,
        'Propose a compact Given When Then acceptance check per supplied requirement ID. Respect exact thresholds and qualifiers in the evidence. If there is no numerical threshold, do not invent one. Label technical suggestions Technical. Never invent evidence. Use the supplied IDs.',input,signal);
      return await client.generate(model,interpretationOutput,
        'Identify possible business and technical readings of each supplied ambiguity. Describe what remains uncertain and give one concise client question. If the question can resolve a listed decision, use its exact decision ID. Otherwise return null for decisionId. Use the supplied source entry IDs.',input,signal);
    } finally {await client.unload(model);}
  });
}
