import { PDF_IMAGE_RESOLUTIONS } from './pdf-image-options.mjs';

export const TOOLS = [
  {
    id:'compress-pdf', name:'Compress PDF', category:'PDF tools', icon:'minimize',
    description:'Reduce PDF file size and compare the original and compressed sizes.', accept:'.pdf,application/pdf',
    fields:[{
      id:'compression', label:'Compression level', kind:'select', value:'balanced',
      options:[['lossless','Lossless'],['balanced','Balanced'],['small','Smaller file']],
      hint:'Lossless keeps the original image quality. Balanced and Smaller file can reduce image detail.',
    }],
  },
  {id:'organize-pdf',name:'PDF Organizer',category:'PDF tools',icon:'organize',featured:true,popular:true,description:'Reorder, rotate, remove and extract PDF pages using page thumbnails.',accept:'.pdf,application/pdf',multi:true,fields:[]},
  {id:'merge-pdf',name:'Merge PDF',category:'PDF tools',icon:'layers',popular:true,description:'Combine PDF files into one document in the order you choose.',accept:'.pdf,application/pdf',multi:true,fields:[]},
  {id:'split-pdf',name:'Split PDF',category:'PDF tools',icon:'scissors',popular:true,description:'Split a PDF into separate files using page ranges.',accept:'.pdf,application/pdf',fields:[{id:'ranges',label:'Page groups',kind:'text',value:'all',hint:'Use all for one PDF per page (up to 200), or enter groups such as 1-3, 4, 5-8.'}]},
  {id:'rotate-pdf',name:'Rotate PDF',category:'PDF tools',icon:'rotate',description:'Rotate all pages or select specific PDF pages by 90°, 180°, or 270°.',accept:'.pdf,application/pdf',fields:[{id:'angle',label:'Clockwise rotation',kind:'select',value:'90',options:[['90','90°'],['180','180°'],['270','270°']]},{id:'pages',label:'Pages to rotate',kind:'text',value:'all',hint:'Use all to rotate every page, or select thumbnails / enter page numbers such as 1, 3-5.'}]},
  {id:'delete-pdf-pages',name:'Delete PDF Pages',category:'PDF tools',icon:'trash',description:'Remove chosen pages and save the remaining PDF.',accept:'.pdf,application/pdf',fields:[{id:'ranges',label:'Pages to delete',kind:'text',value:'2',hint:'Example: 2, 4-6. At least one page must remain.'}]},
  {id:'number-pdf',name:'Add PDF Page Numbers',category:'PDF tools',icon:'hash',description:'Number PDF pages along the bottom center.',accept:'.pdf,application/pdf',fields:[{id:'start',label:'Starting page number',kind:'number',value:'1',min:0},{id:'fontSize',label:'Font size (pt)',kind:'number',value:'12',min:6,max:36}]},
  {id:'watermark-pdf',name:'Watermark PDF',category:'PDF tools',icon:'stamp',description:'Add a diagonal text watermark to each PDF page.',accept:'.pdf,application/pdf',fields:[{id:'watermark',label:'Watermark text (basic Latin)',kind:'text',value:'CONFIDENTIAL'},{id:'opacity',label:'Opacity (%)',kind:'number',value:'20',min:5,max:70}]},
  {id:'images-to-pdf',name:'Images to PDF',category:'PDF tools',icon:'file-plus',popular:true,description:'Combine JPG, PNG and WebP images into a PDF.',accept:'.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp',multi:true,fields:[{id:'paper',label:'Page size',kind:'select',value:'A4',options:[['A4','A4'],['Letter','US Letter']]},{id:'margin',label:'Margins (mm)',kind:'number',value:'10',min:0,max:50}]},
  {
    id:'pdf-to-images', name:'PDF to JPG or PNG', category:'PDF tools', icon:'file-plus',
    description:'Turn selected PDF pages into JPG or PNG images.', accept:'.pdf,application/pdf',
    fields:[
      {id:'ranges', label:'Pages', kind:'text', value:'all', hint:'Use all, click thumbnails, or enter ranges such as 1-3, 5.'},
      {id:'format', label:'Image format', kind:'select', value:'jpg', options:[['jpg','JPG'],['png','PNG']]},
      {id:'dpi', label:'Rendering resolution', kind:'select', value:'150',
        options:PDF_IMAGE_RESOLUTIONS.map(dpi => [String(dpi), dpi + ' DPI']),
        hint:'Sets the pixel dimensions. The image file’s print DPI metadata may differ.'},
      {id:'quality', label:'JPG quality (%)', kind:'number', value:'90', min:1, max:100},
    ],
  },
  {id:'resize-image',name:'Resize Image',category:'Image tools',icon:'maximize',popular:true,description:'Resize images to your exact pixel dimensions.',accept:'image/jpeg,image/png,image/webp',fields:[{id:'width',label:'Width (px)',kind:'number',value:'1200',min:1,max:12000},{id:'height',label:'Height (px)',kind:'number',value:'800',min:1,max:12000},{id:'keepRatio',label:'Preserve aspect ratio',kind:'checkbox',value:true},{id:'format',label:'Output format',kind:'select',value:'original',options:[['original','Keep original'],['image/jpeg','JPG'],['image/png','PNG'],['image/webp','WebP']]}]},
  {id:'compress-image',name:'Compress Image',category:'Image tools',icon:'minimize',popular:true,description:'Export images as smaller JPG or WebP files.',accept:'image/jpeg,image/png,image/webp',fields:[{id:'quality',label:'Quality (%)',kind:'number',value:'75',min:20,max:100},{id:'format',label:'Output format',kind:'select',value:'image/webp',options:[['image/webp','WebP'],['image/jpeg','JPG']]}]},
  {id:'convert-image',name:'Convert Image',category:'Image tools',icon:'refresh',description:'Convert between JPG, PNG and WebP locally.',accept:'image/jpeg,image/png,image/webp',fields:[{id:'format',label:'Convert to',kind:'select',value:'image/webp',options:[['image/webp','WebP'],['image/jpeg','JPG'],['image/png','PNG']]},{id:'quality',label:'Quality (%) for JPG/WebP',kind:'number',value:'90',min:20,max:100}]},
  {id:'crop-image',name:'Crop Image',category:'Image tools',icon:'crop',description:'Crop a JPG, PNG, or WebP image by dragging a crop box or entering exact pixel coordinates.',accept:'image/jpeg,image/png,image/webp',fields:[{id:'x',label:'Left (px)',kind:'number',value:'0',min:0},{id:'y',label:'Top (px)',kind:'number',value:'0',min:0},{id:'width',label:'Crop width (px)',kind:'number',value:'600',min:1},{id:'height',label:'Crop height (px)',kind:'number',value:'400',min:1}]}
];
export const TOOL_MAP = Object.fromEntries(TOOLS.map(tool => [tool.id,tool]));
