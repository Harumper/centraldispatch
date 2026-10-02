// SPDX-License-Identifier: AGPL-3.0-or-later
import { Router } from 'express';
import yamlImportRouter from './import/yamlImport.js';
import yamlExportRouter from './import/yamlExport.js';
import jsonExportRouter from './import/jsonExport.js';
import csvExportRouter from './import/csvExport.js';
import jsonImportRouter from './import/jsonImport.js';
import diffPreviewRouter from './import/diffPreview.js';

const router = Router();

router.use('/', yamlImportRouter);
router.use('/', yamlExportRouter);
router.use('/', jsonExportRouter);
router.use('/', csvExportRouter);
router.use('/', jsonImportRouter);
router.use('/', diffPreviewRouter);

export default router;
