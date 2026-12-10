import express, { type Express } from 'express';
import { z } from 'zod';
import { archiveSchema, localId, snapshotSchema, titleSchema } from '../shared/project';
import { AnalysisError } from './provider';

const saveSchema=z.object({title:titleSchema,snapshot:snapshotSchema,expected:z.number().int().positive().optional()}).strict();
const baselineSchema=z.object({name:titleSchema,snapshot:snapshotSchema,expected:z.number().int().positive()}).strict();
const revision=z.coerce.number().int().positive();

export function registerProjectRoutes(app:Express) {
  const router=express.Router();
  router.use(express.json({limit:'15mb'}));
  router.use((req,res,next)=>{
    if(!['GET','HEAD'].includes(req.method) && req.headers.origin && req.headers.origin!==`http://${req.headers.host}` && req.headers.origin!==`https://${req.headers.host}`) {
      res.status(403).json({error:'Project storage requests must come from the same workspace.'});return;
    }
    next();
  });
  async function storage<T>(create:boolean,action:(store:ReturnType<typeof import('./projectStore').createProjectStore>|undefined)=>T) {
    const module=await import('./projectStore');
    const store=create?module.createProjectStore(module.projectDatabasePath()):module.openExistingProjectStore();
    try {return action(store);}
    finally {store?.close();}
  }
  function requireStore(store:Parameters<Parameters<typeof storage>[1]>[0]) {
    if(!store) throw new AnalysisError(404,'Local project was not found.');
    return store;
  }
  router.get('/',async(_req,res)=>res.json(await storage(false,store=>store?.list() ?? [])));
  router.post('/',async(req,res)=>{
    const data=saveSchema.parse(req.body);
    res.status(201).json(await storage(true,store=>requireStore(store).save(data.title,data.snapshot)));
  });
  router.post('/import',async(req,res)=>{
    const archive=archiveSchema.parse(req.body);
    res.status(201).json(await storage(true,store=>requireStore(store).importArchive(archive)));
  });
  router.get('/:id/archive',async(req,res)=>{
    const id=localId.parse(req.params.id);
    res.json(await storage(false,store=>requireStore(store).archive(id)));
  });
  router.post('/:id/baseline',async(req,res)=>{
    const id=localId.parse(req.params.id);
    const data=baselineSchema.parse(req.body);
    res.json(await storage(false,store=>requireStore(store).baseline(id,data.name,data.snapshot,data.expected)));
  });
  router.post('/:id/restore',async(req,res)=>{
    const id=localId.parse(req.params.id);
    const number=revision.parse(req.body?.revision);
    res.json(await storage(false,store=>requireStore(store).restore(id,number)));
  });
  router.get('/:id',async(req,res)=>{
    const id=localId.parse(req.params.id);
    res.json(await storage(false,store=>requireStore(store).record(id)));
  });
  router.put('/:id',async(req,res)=>{
    const id=localId.parse(req.params.id);
    const data=saveSchema.parse(req.body);
    if(!data.expected) throw new AnalysisError(400,'The current project revision is required.');
    res.json(await storage(false,store=>requireStore(store).save(data.title,data.snapshot,id,data.expected)));
  });
  router.delete('/:id',async(req,res)=>{
    const id=localId.parse(req.params.id);
    await storage(false,store=>requireStore(store).remove(id));
    res.status(204).end();
  });
  const errorHandler:express.ErrorRequestHandler=(error,_req,res,_next)=>{
    void _next;
    if(error instanceof z.ZodError) {res.status(400).json({error:'The project record or archive does not match the supported format.'});return;}
    if(error instanceof AnalysisError) {res.status(error.status).json({error:error.message});return;}
    if(error.status===413) {res.status(413).json({error:'The local archive exceeds the supported size.'});return;}
    res.status(error.status===400?400:500).json({error:'The local project operation failed.'});
  };
  router.use(errorHandler);
  app.use('/api/projects',router);
}
