import { Router } from 'express';
import yamlImportRouter from './import/yamlImport.js';
import yamlExportRouter from './import/yamlExport.js';

const router = Router();

router.use('/', yamlImportRouter);
router.use('/', yamlExportRouter);

export default router;
