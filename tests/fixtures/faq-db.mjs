import {admin} from './home-db.mjs';
import fs from 'node:fs';
const dir=new URL('../../supabase/migrations/',import.meta.url);
const sql=name=>fs.readFileSync(new URL(fs.readdirSync(dir).find(n=>n.endsWith('_'+name+'.sql')),dir),'utf8');
const helper=sql('product_contribution').match(/create function app_private\.owner_only\(\)[\s\S]*?end \$\$;/)[0];
await admin(helper+sql('product_photo_logos')+sql('customer_faqs'));
await admin(sql('daily_highlight'));
