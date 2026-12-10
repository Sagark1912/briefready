import type { DecisionRule, FeatureId, FeatureRule, KnowledgeBase, RuleGate } from './types';

export const KNOWLEDGE_VERSION='1.0.0';
type Args={aliases?:string[];gate?:RuleGate|'Explicit mention';importance?:DecisionRule['importance'];related?:DecisionRule['related'];external?:string;readiness?:boolean};
function decision(id:string,label:string,pattern:RegExp,question:string,acceptance:string,explanation:string,options:Args={}):DecisionRule {
  return {id,label,aliases:options.aliases ?? [label.toLowerCase()],applicability:options.gate ?? 'Category',
    importance:options.importance ?? 'Medium',validation:{pattern,explanation:'A source-backed statement must supply a specific decision. A mention creates a review item.'},
    question,acceptance,explanation,readiness:options.readiness ?? true,related:options.related,external:options.external};
}
function feature(id:FeatureId,label:string,pattern:RegExp,aliases:string[],explanation:string,decisions:DecisionRule[]):FeatureRule {
  return {id,label,pattern,aliases,explanation,decisions:decisions.map(item=>({...item,applicability:{feature:id}}))};
}

export const features:FeatureRule[]=[
  feature('payments','Online payments',/\b(?:online payments?|payments?|pay online|payment gateway|stripe|paypal|razorpay|refunds?)\b/i,['online payments','payment gateway','pay online','checkout payments'],
    'Detailed integration decisions only apply after online payments are explicitly in scope.',[
    decision('payment_method','Payment methods',/\b(?:credit cards?|debit cards?|UPI|bank transfer|apple pay|google pay|cash on delivery|cards? and)\b/i,'Which online payment methods are in scope?','Verify an authorized transaction for each agreed method.','Methods determine the supported checkout paths.'),
    decision('payment_provider','Payment provider',/\b(?:stripe|paypal|razorpay|adyen|square|payment provider\s+(?:is|will be)\s+\S+)\b/i,'Which payment provider and account will the project use?','Verify an authorized transaction in the agreed provider environment.','An external provider may require access, credentials and operational ownership.',{external:'Payment provider account',related:[{to:'payment_method',relation:'Depends on'}]}),
    decision('payment_failure','Payment failure handling',/\b(?:retry|retrying|declined|failed payment)\b.{0,45}\b(?:show|message|retry|order|notify|remain|cancel)\b/i,'What should the customer and order system do after a failed payment?','Verify the agreed customer and order behavior when authorization fails.','Failure behavior protects customers and prevents inconsistent order state.',{related:[{to:'payment_provider',relation:'Depends on'}]}),
    decision('refund_ownership','Refund responsibility',/\b(?:client|merchant|support team|ops team|store manager)\b.{0,40}\b(?:handle|issue|approve|process)\w* refunds?\b/i,'Who approves and processes refunds, and where?','Verify that the agreed owner can follow the refund process.','A refund decision assigns operational responsibility.')
  ]),
  feature('login','User login',/\b(?:login|log\s*in|logging\s+in|sign\s*in|authentication|account recovery|customer accounts?|user accounts?|passwordless|sso)\b/i,['login','sign in','authentication','account recovery','customer accounts'],
    'Identity, recovery, permissions and session decisions apply when account access is in scope.',[
    decision('authentication_method','Authentication method',/\b(?:single sign.on|sso|passkeys?|passwordless|email and password|one.time code|oauth|saml)\b/i,'How should users authenticate?','Verify successful and unsuccessful authentication using the agreed method.','The authentication method controls account access.'),
    decision('account_recovery','Account recovery',/\b(?:reset link|recovery email|backup code|admin resets?)\b/i,'How should users regain access to an account?','Verify the agreed recovery path for a locked-out user.','A recovery path supports users who lose access.'),
    decision('access_permissions','Access permissions',/\b(?:admin|editor|viewer|guest|member)s?\b.{0,42}\b(?:can|cannot|may|may not|only)\b/i,'Which roles can view or change each protected area?','Verify access for each agreed role and protected operation.','Permissions define what authenticated users can do.'),
    decision('session_behavior','Session behavior',/\b(?:session|sign.?out|log.?out)\b.{0,30}\b(?:minutes?|hours?|expires?|device|timeout)\b/i,'When should a session expire or be ended?','Verify the agreed session expiry and sign-out behavior.','Session choices affect security and usability.',{related:[{to:'authentication_method',relation:'Depends on'}]})
  ]),
  feature('hosting','Managed hosting',/\b(?:host(?:ing|ed)?|deploy(?:ment)?|dns|domain hosting)\b/i,['hosting','deployment','dns'],
    'Deployment follow-ups depend on explicit hosting scope.',[
    decision('deployment_ownership','Deployment responsibility',/\b(?:client|developer|operations team|agency)\b.{0,40}\b(?:deploy|host|manage|provide)\w*\b/i,'Who owns hosting access and deployment?','Verify handoff and deployment access with the agreed owner.','The host and operator determine deployment handoff.',{external:'Hosting environment access'}),
    decision('rollback','Rollback procedure',/\brollback\b.{0,50}\b(?:restore|previous|snapshot|version|backup)\b/i,'What recovery or rollback procedure should be supported?','Verify recovery to the agreed deployment state.','A rollback decision bounds deployment failures.')
  ]),
  feature('tracking','Analytics tracking',/\b(?:analytics|conversion tracking|tracking pixel|telemetry)\b/i,['analytics','tracking pixel'],
    'Tracking-related data decisions apply only when tracking is in scope.',[
    decision('tracking_consent','Tracking consent',/\b(?:opt.in|opt.out|consent banner|essential only|anonymize)\b/i,'Which tracking requires consent and what should happen when consent is denied?','Verify the agreed behavior before and after a consent decision.','Consent choices control data collection.')
  ]),
  feature('offline','Offline operation',/\b(?:offline mode|offline access|work offline|offline operation)\b/i,['offline','offline mode'],
    'Offline behavior needs an explicit decision about later synchronization.',[
    decision('offline_sync','Synchronization conflicts',/\b(?:last write wins|manual merge|read.only offline|conflict dialog)\b/i,'How should changes made offline synchronize or resolve conflicts?','Verify reconnect and conflicting-edit behavior.','Synchronization rules determine what happens after loss of connectivity.')
  ]),
  feature('hardware','Hardware integration',/\b(?:sensors?|microcontrollers?|firmware|actuators?|hardware)\b/i,['sensors','firmware','hardware'],
    'Hardware integration introduces physical interface and test decisions.',[
    decision('device_interface','Device interface',/\b(?:i2c|spi|uart|can bus|usb|gpio|bluetooth)\b/i,'Which device interfaces and tolerances are agreed?','Verify the target device at agreed interface limits.','Interfaces constrain hardware compatibility.',{external:'Target test hardware'})
  ]),
  feature('connected_devices','Connected devices',/\b(?:iot|connected devices?|mqtt|device fleet|smart sensors?)\b/i,['IoT','MQTT','connected devices'],
    'Networked devices introduce onboarding, connection and remote failure decisions.',[
    decision('device_provisioning','Device provisioning',/\b(?:qr code|device certificate|factory enrollment|manual pairing)\b/i,'How will devices be identified, enrolled, and removed?','Verify enrollment and removal on a representative device.','Provisioning controls fleet identity and access.'),
    decision('disconnect_behavior','Disconnected device behavior',/\b(?:buffer locally|store and forward|retry interval|fail safe)\b/i,'How should devices behave while disconnected?','Verify behavior during network loss and recovery.','Connection loss can affect data and device behavior.',{related:[{to:'device_provisioning',relation:'Depends on'}]})
  ]),
  feature('data_processing','Data processing',/\b(?:dataset|training data|personal data|data processing|machine learning model)\b/i,['dataset','training data','personal data'],
    'Data processing introduces data access, retention and evaluation decisions.',[
    decision('retention_policy','Data retention policy',/\b(?:retain|retention|delete)\w*\b.{0,36}\b(?:\d+\s*(?:days?|months?|years?)|immediately|never)\b/i,'Which data will be retained and for how long?','Verify retention and deletion against the agreed policy.','Retention affects storage, privacy and deletion behavior.')
  ])
];

const general=[
  decision('objective','Objective',/\b(?:objective|goal|purpose)\s+(?:is|:|will be)\s*\S+/i,'What outcome should this project achieve?','Verify the agreed outcome with the project owner.','An objective bounds scope.',{importance:'High'}),
  decision('deliverables','Deliverables',/\b(?:build|create|design|deliver|develop)\b.{0,80}\S/i,'Which deliverables are explicitly in scope?','Verify delivery of the agreed artifacts.','The deliverables define what handoff includes.',{importance:'High'}),
  decision('audience','Target audience',/\b(?:audience|intended users|users are|target users)\s*(?:is|are|:|will be)?\s+\S+/i,'Who are the intended users or recipients?','Review the result with a representative user.','Audience affects design and acceptance.'),
  decision('budget','Budget',/\b(?:budget|cost)\b.{0,30}(?:\d|\b(?:fixed|approved|none|unlimited)\b)/i,'What budget or spending limits should the project follow?','Confirm the agreed budget constraint.','A budget decision can constrain project scope.',{importance:'High'}),
  decision('deadline','Deadline',/\b(?:deadline|deliver by|due by|within)\b.{0,30}\b(?:\d|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\w*/i,'What delivery date and milestones should we plan around?','Confirm delivery against the agreed date or milestone.','Timing constrains planning and handoff.',{importance:'High'}),
  decision('responsibilities','Responsibilities',/\b(?:client|developer|owner|agency|team)\b.{0,35}\b(?:will|must|owns|handles|provides)\b/i,'Who owns approvals, inputs, and handoff?','Verify named owners for each agreed handoff.','Named owners reduce handoff uncertainty.'),
  decision('acceptance_criteria','Acceptance criteria',/\b(?:acceptance criteri(?:a|on)|accept if|pass(?:es)? if|must pass)\b.{5,70}/i,'What observable checks determine acceptance?','Run the client-agreed acceptance checks.','Acceptance requires observable checks.',{importance:'High'})
];

const definitions:Omit<KnowledgeBase,'version'>[]=[
  {id:'general',label:'General',aliases:['general project'],dimensions:general,featureIds:[],explanation:'General decisions apply across project types.'},
  {id:'website',label:'Website Development',aliases:['website','web site','landing page','web portal'],detect:/\b(?:website|web site|landing page|web portal)\b/i,featureIds:['login','hosting','tracking'],explanation:'Website projects often need content, structure and accessibility decisions.',dimensions:[
    decision('page_names','Page structure',/\b(?:home page|contact page|about page|\d+ pages?|(?:one|two|three|four|five|six|seven|eight|nine|ten) pages?)\b/i,'Which pages and navigation items are in scope?','Verify the agreed pages and navigation links.','Page structure describes the website boundaries.',{aliases:['pages','sitemap','navigation']}),
    decision('content_ownership','Content ownership',/\b(?:client|agency|developer)\b.{0,35}\b(?:provides?|writes?|edits?|will provide)\b.{0,25}\b(?:content|copy|images)\b/i,'Who provides and maintains content and images?','Verify that agreed content inputs are available.','Content inputs can block handoff.'),
    decision('accessibility','Accessibility target',/\b(?:wcag\s*\d|keyboard navigation|screen reader|contrast ratio)\b/i,'Which accessibility standards or user needs must we support?','Verify the agreed accessibility checks.','Accessibility expectations need observable targets.')
  ]},
  {id:'ecommerce',label:'E-commerce Development',aliases:['e-commerce','ecommerce','online store','shopping cart','storefront'],detect:/\b(?:e[ -]?commerce|online (?:store|shop)|shopping cart|storefront)\b/i,featureIds:['payments','login','hosting','tracking'],explanation:'Commerce requires a payment-scope decision even if the project excludes online payments.',dimensions:[
    decision('product_catalog','Product catalog',/\b(?:sku|product variants?|inventory tracking|catalog import)\b/i,'Which products, variants, and inventory details are in scope?','Verify a representative product and variant.','Catalog scope affects the purchase flow.'),
    decision('fulfillment','Order fulfillment',/\b(?:store pickup|digital delivery|shipping carrier|same.day delivery|courier)\b/i,'How are orders fulfilled after checkout?','Verify handoff of a representative order.','Fulfillment applies whether checkout uses online payment or another method.')
  ]},
  {id:'mobile',label:'Mobile App Development',aliases:['mobile app','android','ios','iphone app'],detect:/\b(?:mobile app(?:lication)?|android app|ios app|iphone app)\b/i,featureIds:['login','offline','tracking'],explanation:'Mobile scope depends on target platforms and release responsibilities.',dimensions:[
    decision('platforms','Mobile platforms',/\b(?:android|ios|iphone|ipad)\b/i,'Which operating systems and device ranges should be supported?','Verify the agreed flows on supported devices.','Platform coverage affects testing.'),
    decision('deployment','App release owner',/\b(?:client|developer|agency)\b.{0,35}\b(?:publish|submit|release)\w*\b/i,'Who owns publishing and store accounts?','Verify release access and handoff.','Store publishing requires account access.',{external:'App store account'})
  ]},
  {id:'software',label:'Software Development',aliases:['software application','desktop app','dashboard','business system'],detect:/\b(?:software (?:application|system)|desktop app|business system|admin dashboard)\b/i,featureIds:['login','hosting','offline','data_processing'],explanation:'Software scope needs a target environment and explicit data boundaries.',dimensions:[
    decision('platforms','Runtime environments',/\b(?:windows|linux|macos|intranet|browser.only|on.premises)\b/i,'Where will the software run?','Verify installation or execution in the agreed environments.','The runtime environment constrains deployment.'),
    decision('data_migration','Data migration',/\b(?:csv import|legacy migration|import existing records|no migration)\b/i,'Do existing records need to be imported or migrated?','Verify sample records against the agreed migration decision.','Migration is relevant when existing data is part of the project.',{gate:'Explicit mention',aliases:['migration','legacy records','import existing']})
  ]},
  {id:'uiux',label:'UI/UX Design',aliases:['ui/ux','wireframe','prototype','ux research'],detect:/\b(?:ui\s*\/\s*ux|wireframes?|ux research|ui design|prototype design)\b/i,featureIds:[],explanation:'Design scope needs a boundary around screens, flows and prototype fidelity.',dimensions:[
    decision('screens','Screens and flows',/\b(?:onboarding|checkout flow|login screen|\d+ screens?)\b/i,'Which screens and user flows should the design cover?','Verify the agreed screens and flow transitions.','Screens and flows determine review boundaries.'),
    decision('prototype','Prototype fidelity',/\b(?:low.fidelity|high.fidelity|clickable prototype|static mockup)\b/i,'What prototype fidelity and interactions are expected?','Verify that the agreed prototype interactions can be reviewed.','Prototype fidelity guides deliverable expectations.')
  ]},
  {id:'graphic',label:'Graphic Design',aliases:['logo','visual identity','brand design','graphic design'],detect:/\b(?:logo|visual identity|brand design|graphic design|poster design)\b/i,featureIds:[],explanation:'Graphic design needs identity constraints and output formats.',dimensions:[
    decision('branding','Brand guidance',/\b(?:brand guidelines|brand style|logo usage|#[\da-f]{6})\b/i,'Which brand materials and design constraints should be followed?','Review the artwork against the agreed brand guidance.','Brand guidance informs the design.'),
    decision('file_formats','Artwork formats',/\b(?:svg|png|jpeg|pdf|eps|ai source)\b/i,'Which formats, sizes, and uses should the artwork support?','Verify that each agreed file opens and matches its specification.','Output formats affect handoff.')
  ]},
  {id:'ai_ml',label:'AI/ML',aliases:['machine learning','ai model','llm','training data'],detect:/\b(?:machine learning|ai model|llm|training data|model training)\b/i,featureIds:['data_processing'],explanation:'AI/ML projects need evaluation and data provenance decisions.',dimensions:[
    decision('dataset','Dataset and permissions',/\b(?:client.provided dataset|public dataset|licensed data|synthetic data|labeled data)\b/i,'Which datasets may be used and who supplies access?','Verify data access and provenance against the agreement.','Dataset access and licensing constrain the work.',{external:'Dataset access'}),
    decision('evaluation','Evaluation criteria',/\b(?:accuracy|precision|recall|f1|latency|test set)\b.{0,30}\b\d|\bheld.out test set\b/i,'Which evaluation data and acceptance metrics should we use?','Run the agreed evaluation protocol.','Evaluation needs agreed metrics and data.')
  ]},
  {id:'embedded',label:'Embedded Systems',aliases:['embedded system','firmware','microcontroller','esp32','stm32','arduino'],detect:/\b(?:embedded system|firmware|microcontroller|esp32|stm32|arduino|rtos|sensor device|monitoring device)\w*\b/i,featureIds:['hardware'],explanation:'Embedded products need decisions about power and operating limits.',dimensions:[
    decision('power','Power constraints',/\b(?:\d+\s*(?:v|ma|mah|watts?)|battery life of|usb power)\b/i,'What power supply and power limits should the target meet?','Measure operation against the agreed power limits.','Power limits constrain hardware and firmware.'),
    decision('operating_environment','Operating environment',/\b(?:\d+\s*(?:°c|degrees)|ip\d\d|indoor only|outdoor use)\b/i,'Under what operating conditions must the device work?','Verify operation under the agreed environmental conditions.','Operating limits inform the test plan.')
  ]},
  {id:'iot',label:'IoT Projects',aliases:['iot','device fleet','connected device'],detect:/\b(?:iot|device fleet|connected devices?|mqtt)\b/i,featureIds:['hardware','connected_devices','data_processing'],explanation:'Connected products need device and network responsibilities.',dimensions:[
    decision('protocols','Connectivity protocols',/\b(?:mqtt|zigbee|thread|lorawan|wi.fi|ethernet|ble)\b/i,'Which network and device protocols are in scope?','Verify interoperability on the agreed protocols.','Protocols define interoperability boundaries.')
  ]},
  {id:'video',label:'Video Editing',aliases:['video editing','edit video','footage'],detect:/\b(?:video editing|edit (?:a |the )?video|footage|motion graphics)\b/i,featureIds:[],explanation:'Video scope needs media inputs and delivery format.',dimensions:[
    decision('source_footage','Media inputs and rights',/\b(?:client provides?|licensed stock|royalty.free audio|provided footage)\b/i,'Who supplies the footage, music, and rights?','Verify access to all agreed media and usage rights.','Media rights and source access affect delivery.'),
    decision('export_format','Video delivery format',/\b(?:1080p|4k|mp4|mov|h\.264|\d+\s*fps)\b/i,'Which resolutions, aspect ratios, durations, and formats are needed?','Verify exports against the approved delivery settings.','Delivery format determines export checks.')
  ]},
  {id:'marketing',label:'Marketing',aliases:['marketing campaign','campaign','advertising'],detect:/\b(?:marketing campaign|advertising campaign|ad campaign|marketing strategy)\b/i,featureIds:['tracking'],explanation:'Campaign plans need channel and outcome decisions.',dimensions:[
    decision('channels','Campaign channels',/\b(?:email campaign|instagram|linkedin|search ads|google ads|tiktok|paid social)\b/i,'Which channels and campaign assets are in scope?','Verify deliverables for each agreed channel.','Channels affect formats and distribution.'),
    decision('performance_metrics','Reporting metrics',/\b(?:ctr|conversions?|reach|impressions|roi)\b.{0,35}\b(?:\d|weekly|monthly)\b/i,'Which metrics and reporting cadence should we use?','Verify the report includes the agreed metrics.','Outcome metrics guide reporting.')
  ]},
  {id:'content',label:'Content Creation',aliases:['content creation','articles','blog posts','copywriting'],detect:/\b(?:content creation|copywriting|blog posts?|write (?:an? |\d+ )?articles?)\b/i,featureIds:[],explanation:'Content work needs editorial tone and publication responsibility.',dimensions:[
    decision('tone','Editorial tone',/\b(?:formal tone|conversational|brand voice|style guide|plain language)\b/i,'Which voice, tone, and style rules apply?','Review sample content against the editorial guidance.','Tone sets the editorial review criteria.'),
    decision('channels','Publishing destinations',/\b(?:website blog|newsletter|linkedin|magazine|help center)\b/i,'Where will the content be published and who owns publishing?','Verify agreed formats for each destination.','Publishing destinations set format constraints.')
  ]}
];
export const knowledgeBases:KnowledgeBase[]=definitions.map(base=>({...base,version:KNOWLEDGE_VERSION}));

export function categoryRules(id:string) {
  const base=knowledgeBases.find(item=>item.id===id);
  if(!base || base.id==='general') return general;
  const inherited=base.id==='ecommerce'?knowledgeBases.find(item=>item.id==='website')?.dimensions ?? []:[];
  return [...new Map([...general,...inherited,...base.dimensions].map(rule=>[rule.id,rule])).values()];
}
