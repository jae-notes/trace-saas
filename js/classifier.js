(function (globalScope) {
  'use strict';

  // US states, Canadian provinces, and common country codes that frequently trail POS descriptors
  const REGION_CODES = new Set([
    'ON', 'QC', 'BC', 'AB', 'MB', 'SK', 'NS', 'NB', 'NL', 'PE', 'NT', 'NU', 'YT',
    'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL',
    'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT',
    'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI',
    'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY', 'DC',
    'CAN', 'USA', 'US', 'UK', 'GBR', 'IRL', 'NLD', 'LUX', 'SGP'
  ]);

  const TRAILING_CITIES = new Set([
    'TORONTO', 'VANCOUVER', 'MONTREAL', 'CALGARY', 'OTTAWA', 'EDMONTON', 'WINNIPEG',
    'MISSISSAUGA', 'MARKHAM', 'BRAMPTON', 'WATERLOO', 'HALIFAX', 'VICTORIA', 'BURNABY',
    'CUPERTINO', 'SEATTLE', 'LOS GATOS', 'SAN FRANCISCO', 'SAN JOSE', 'MOUNTAIN VIEW',
    'MENLO PARK', 'PALO ALTO', 'NEW YORK', 'BROOKLYN', 'AUSTIN', 'CHICAGO', 'BOSTON',
    'REDMOND', 'SANTA MONICA', 'BEAVERTON', 'DUBLIN', 'LONDON', 'AMSTERDAM', 'LUXEMBOURG'
  ]);

  // Umbrella billing descriptors that frequently bundle distinct subscriptions / price tiers
  const UMBRELLA_PATTERNS = [
    /^APPLE(?:\s+COM)?(?:\s+BILL)?$/,
    /^APPLE\s+SERVICES$/,
    /^ITUNES(?:\s+APP\s+STORE)?$/,
    /^APP\s+STORE$/,
    /^GOOGLE(?:\s+SERVICES|\s+PLAY|\s+BILL)?$/,
    /^AMZN(?:\s+DIGITAL|\s+MKTP|\s+PRIME)?$/,
    /^AMAZON(?:\s+DIGITAL|\s+MKTP|\s+SERVICES)?$/,
    /^PAYPAL$/,
    /^MICROSOFT$/,
    /^MSFT$/
  ];

  // Curated subscription & recurring bill dictionary: [regex, canonicalBrand, category, variableBill]
  const SUBSCRIPTION_BRANDS = [
    // Streaming & Media
    [/\bNETFLIX\b/i, 'Netflix', 'Streaming', false],
    [/\bSPOTIFY\b/i, 'Spotify', 'Streaming', false],
    [/\bYOUTUBE\s*TV\b/i, 'YouTube TV', 'Streaming', false],
    [/\bYOUTUBE(?:\s*PREMIUM|\s*MUSIC)?\b/i, 'YouTube Premium', 'Streaming', false],
    [/\bDISNEY\s*(?:PLUS|\+)\b/i, 'Disney+', 'Streaming', false],
    [/\bCRAVE\b/i, 'Crave', 'Streaming', false],
    [/\bAPPLE\s*TV\b/i, 'Apple TV+', 'Streaming', false],
    [/\bAPPLE\s*MUSIC\b/i, 'Apple Music', 'Streaming', false],
    [/\bAPPLE\s*ONE\b/i, 'Apple One', 'Streaming', false],
    [/\bICLOUD\b/i, 'iCloud+', 'Cloud', false],
    [/\bAPPLE(?:\.COM|\s+COM)?[\s/]+BILL\b/i, 'Apple', 'Digital Services', false],
    [/\bITUNES\b/i, 'Apple', 'Digital Services', false],
    [/\bHULU\b/i, 'Hulu', 'Streaming', false],
    [/\bHBO\s*MAX\b|\bMAX\.COM\b/i, 'Max', 'Streaming', false],
    [/\bPARAMOUNT\b/i, 'Paramount+', 'Streaming', false],
    [/\bPEACOCK\b/i, 'Peacock', 'Streaming', false],
    [/\bCRUNCHYROLL\b/i, 'Crunchyroll', 'Streaming', false],
    [/\bAUDIBLE\b/i, 'Audible', 'Streaming', false],
    [/\bKINDLE\s+UNLIMITED\b/i, 'Kindle Unlimited', 'Streaming', false],
    [/\bTIDAL\b/i, 'Tidal', 'Streaming', false],
    [/\bSIRIUS\s*XM\b/i, 'SiriusXM', 'Streaming', false],
    [/\bPRIME\s*VIDEO\b/i, 'Prime Video', 'Streaming', false],
    [/\bAMAZON\s*PRIME\b|\bAMZN\s*PRIME\b/i, 'Amazon Prime', 'Membership', false],
    [/\bDAZN\b/i, 'DAZN', 'Streaming', false],
    [/\bTWITCH\b/i, 'Twitch', 'Streaming', false],
    [/\bPATREON\b/i, 'Patreon', 'Membership', false],
    [/\bSUBSTACK\b/i, 'Substack', 'News', false],
    [/\bMEDIUM\b/i, 'Medium', 'News', false],
    [/\bNYTIMES\b|\bNEW\s+YORK\s+TIMES\b/i, 'NYTimes', 'News', false],
    [/\bWASHINGTON\s+POST\b|\bWAPO\b/i, 'Washington Post', 'News', false],
    [/\bWALL\s+STREET\s+JOURNAL\b|\bWSJ\b/i, 'Wall Street Journal', 'News', false],
    [/\bTHE\s+ECONOMIST\b|\bECONOMIST\b/i, 'The Economist', 'News', false],
    [/\bTHE\s+ATHLETIC\b/i, 'The Athletic', 'News', false],
    [/\bGLOBE\s+AND\s+MAIL\b/i, 'The Globe and Mail', 'News', false],
    [/\bBLOOMBERG\b/i, 'Bloomberg', 'News', false],

    // SaaS, AI & Cloud
    [/\bOPENAI\b|\bCHATGPT\b/i, 'ChatGPT', 'SaaS', false],
    [/\bANTHROPIC\b|\bCLAUDE\b/i, 'Claude', 'SaaS', false],
    [/\bCURSOR\b/i, 'Cursor', 'SaaS', false],
    [/\bGITHUB\b/i, 'GitHub', 'SaaS', false],
    [/\bFIGMA\b/i, 'Figma', 'SaaS', false],
    [/\bNOTION\b/i, 'Notion', 'SaaS', false],
    [/\bSLACK\b/i, 'Slack', 'SaaS', false],
    [/\bZOOM(?:\.US|\s+VIDEO|\s+COM)?\b/i, 'Zoom', 'SaaS', false],
    [/\bADOBE\b/i, 'Adobe', 'SaaS', false],
    [/\bMICROSOFT\s*365\b|\bOFFICE\s*365\b/i, 'Microsoft 365', 'SaaS', false],
    [/\bMICROSOFT\b|\bMSFT\b/i, 'Microsoft', 'SaaS', false],
    [/\bXBOX\s*(?:GAME\s*PASS|LIVE)?\b/i, 'Xbox', 'Gaming', false],
    [/\bPLAYSTATION\b|\bSONY\s*INTERACTIVE\b/i, 'PlayStation', 'Gaming', false],
    [/\bNINTENDO\b/i, 'Nintendo', 'Gaming', false],
    [/\bGOOGLE\s*ONE\b|\bGOOGLE\s*STORAGE\b/i, 'Google One', 'Cloud', false],
    [/\bGOOGLE\s*WORKSPACE\b|\bGSUITE\b/i, 'Google Workspace', 'SaaS', false],
    [/\bGOOGLE\s*\*?\s*SERVICES\b|\bGOOGLE\s*PLAY\b/i, 'Google Services', 'Digital Services', false],
    [/\bDROPBOX\b/i, 'Dropbox', 'Cloud', false],
    [/\b1PASSWORD\b|\bONEPASSWORD\b/i, '1Password', 'SaaS', false],
    [/\bBITWARDEN\b/i, 'Bitwarden', 'SaaS', false],
    [/\bPROTON\b/i, 'Proton', 'SaaS', false],
    [/\bNORDVPN\b|\bNORD\s+SECURITY\b/i, 'NordVPN', 'SaaS', false],
    [/\bEXPRESSVPN\b/i, 'ExpressVPN', 'SaaS', false],
    [/\bMULLVAD\b/i, 'Mullvad VPN', 'SaaS', false],
    [/\bSURFSHARK\b/i, 'Surfshark', 'SaaS', false],
    [/\bCLOUDFLARE\b/i, 'Cloudflare', 'SaaS', false],
    [/\bVERCEL\b/i, 'Vercel', 'SaaS', false],
    [/\bNETLIFY\b/i, 'Netlify', 'SaaS', false],
    [/\bAMAZON\s+WEB\s+SERVICES\b|\bAWS\b/i, 'AWS', 'Cloud', true],
    [/\bDIGITALOCEAN\b/i, 'DigitalOcean', 'Cloud', true],
    [/\bHEROKU\b/i, 'Heroku', 'Cloud', true],
    [/\bLINEAR\b/i, 'Linear', 'SaaS', false],
    [/\bATLASSIAN\b|\bJIRA\b/i, 'Atlassian', 'SaaS', false],
    [/\bCANVA\b/i, 'Canva', 'SaaS', false],
    [/\bGRAMMARLY\b/i, 'Grammarly', 'SaaS', false],
    [/\bLINKEDIN\b/i, 'LinkedIn', 'SaaS', false],
    [/\bEVERNOTE\b/i, 'Evernote', 'SaaS', false],
    [/\bTODOIST\b/i, 'Todoist', 'SaaS', false],
    [/\bMAILCHIMP\b/i, 'Mailchimp', 'SaaS', false],
    [/\bSHOPIFY\b/i, 'Shopify', 'SaaS', false],
    [/\bSQUARESPACE\b/i, 'Squarespace', 'SaaS', false],
    [/\bWIX\b/i, 'Wix', 'SaaS', false],
    [/\bGODADDY\b/i, 'GoDaddy', 'SaaS', false],
    [/\bNAMECHEAP\b/i, 'Namecheap', 'SaaS', false],
    [/\bBACKBLAZE\b/i, 'Backblaze', 'Cloud', false],
    [/\bDUOLINGO\b/i, 'Duolingo', 'SaaS', false],
    [/\bHEADSPACE\b/i, 'Headspace', 'Wellness', false],
    [/\bCALM\b/i, 'Calm', 'Wellness', false],
    [/\bSTRAVA\b/i, 'Strava', 'Fitness', false],
    [/\bWHOOP\b/i, 'WHOOP', 'Fitness', false],
    [/\bOURA\b/i, 'Oura', 'Fitness', false],
    [/\bUBER\s*(?:ONE|PASS)\b/i, 'Uber One', 'Membership', false],
    [/\bDASHPASS\b/i, 'DashPass', 'Membership', false],
    [/\bINSTACART\s*(?:PLUS|\+|EXPRESS)\b/i, 'Instacart+', 'Membership', false],

    // Telecom & Internet
    [/\bROGERS\s+WIRELESS\b/i, 'Rogers Wireless', 'Telecom', true],
    [/\bROGERS\b/i, 'Rogers', 'Telecom', true],
    [/\bBELL\s+MOBILITY\b/i, 'Bell Mobility', 'Telecom', true],
    [/\bBELL\s+CANADA\b|\bBELL\s+INTERNET\b|\bBELL\b/i, 'Bell', 'Telecom', true],
    [/\bTELUS\s+MOBILITY\b/i, 'Telus Mobility', 'Telecom', true],
    [/\bTELUS\b/i, 'Telus', 'Telecom', true],
    [/\bFIDO\b/i, 'Fido', 'Telecom', true],
    [/\bKOODO\b/i, 'Koodo', 'Telecom', true],
    [/\bVIRGIN\s*(?:PLUS|MOBILE)\b/i, 'Virgin Plus', 'Telecom', true],
    [/\bFREEDOM\s+MOBILE\b/i, 'Freedom Mobile', 'Telecom', true],
    [/\bPUBLIC\s+MOBILE\b/i, 'Public Mobile', 'Telecom', false],
    [/\bSHAW\b/i, 'Shaw', 'Telecom', true],
    [/\bVIDEOTRON\b/i, 'Vidéotron', 'Telecom', true],
    [/\bCOGECO\b/i, 'Cogeco', 'Telecom', true],
    [/\bTEKSAVVY\b/i, 'TekSavvy', 'Telecom', false],
    [/\bOXIO\b/i, 'Oxio', 'Telecom', false],
    [/\bVERIZON\b/i, 'Verizon', 'Telecom', true],
    [/\bAT&T\b|\bATT\b/i, 'AT&T', 'Telecom', true],
    [/\bT-?MOBILE\b/i, 'T-Mobile', 'Telecom', true],
    [/\bXFINITY\b|\bCOMCAST\b/i, 'Xfinity', 'Telecom', true],
    [/\bSPECTRUM\b/i, 'Spectrum', 'Telecom', true],
    [/\bMINT\s+MOBILE\b/i, 'Mint Mobile', 'Telecom', false],
    [/\bGOOGLE\s+FI\b/i, 'Google Fi', 'Telecom', true],
    [/\bSTARLINK\b/i, 'Starlink', 'Telecom', false],

    // Utilities & Insurance
    [/\bTORONTO\s+HYDRO\b/i, 'Toronto Hydro', 'Utilities', true],
    [/\bHYDRO\s+ONE\b/i, 'Hydro One', 'Utilities', true],
    [/\bBC\s+HYDRO\b/i, 'BC Hydro', 'Utilities', true],
    [/\bHYDRO[\s-]QUEBEC\b/i, 'Hydro-Québec', 'Utilities', true],
    [/\bENBRIDGE\b/i, 'Enbridge', 'Utilities', true],
    [/\bFORTIS\s*BC\b/i, 'FortisBC', 'Utilities', true],
    [/\bEPCOR\b/i, 'EPCOR', 'Utilities', true],
    [/\bCON\s*ED\b|\bCONSOLIDATED\s+EDISON\b/i, 'ConEd', 'Utilities', true],
    [/\bPG&E\b|\bPACIFIC\s+GAS\b/i, 'PG&E', 'Utilities', true],
    [/\bDUKE\s+ENERGY\b/i, 'Duke Energy', 'Utilities', true],
    [/\bGEICO\b/i, 'GEICO', 'Insurance', true],
    [/\bPROGRESSIVE\b/i, 'Progressive', 'Insurance', true],
    [/\bSTATE\s+FARM\b/i, 'State Farm', 'Insurance', true],
    [/\bALLSTATE\b/i, 'Allstate', 'Insurance', true],
    [/\bINTACT\s+INSURANCE\b|\bINTACT\b/i, 'Intact Insurance', 'Insurance', true],
    [/\bAVIVA\b/i, 'Aviva Insurance', 'Insurance', true],
    [/\bBELAIRDIRECT\b/i, 'belairdirect', 'Insurance', true],
    [/\bSONNET\s+INSURANCE\b|\bSONNET\b/i, 'Sonnet Insurance', 'Insurance', true],
    [/\bLEMONADE\b/i, 'Lemonade Insurance', 'Insurance', false],
    [/\bTD\s+INSURANCE\b/i, 'TD Insurance', 'Insurance', true],
    [/\bRBC\s+INSURANCE\b/i, 'RBC Insurance', 'Insurance', true],
    [/\bMANULIFE\b/i, 'Manulife', 'Insurance', true],
    [/\bSUN\s+LIFE\b/i, 'Sun Life', 'Insurance', true],
    [/\bRING\s*(?:PROTECT|PLAN)?\b/i, 'Ring', 'Security', false],
    [/\bADT\b/i, 'ADT', 'Security', false],
    [/\bSIMPLISAFE\b/i, 'SimpliSafe', 'Security', false],

    // Gyms & Fitness
    [/\bGOODLIFE\s*FITNESS\b|\bGOODLIFE\b/i, 'GoodLife Fitness', 'Fitness', false],
    [/\bLA\s+FITNESS\b/i, 'LA Fitness', 'Fitness', false],
    [/\bEQUINOX\b/i, 'Equinox', 'Fitness', false],
    [/\bPLANET\s+FITNESS\b/i, 'Planet Fitness', 'Fitness', false],
    [/\bANYTIME\s+FITNESS\b/i, 'Anytime Fitness', 'Fitness', false],
    [/\bYMCA\b/i, 'YMCA', 'Fitness', false],
    [/\bPELOTON\b/i, 'Peloton', 'Fitness', false],
    [/\bCLASSPASS\b/i, 'ClassPass', 'Fitness', false],
    [/\bORANGETHEORY\b/i, 'Orangetheory Fitness', 'Fitness', false],
    [/\bFIT4LESS\b/i, 'Fit4Less', 'Fitness', false],
    [/\bMOVATI\b/i, 'Movati Athletic', 'Fitness', false],
    [/\bCRUNCH\s+FITNESS\b/i, 'Crunch Fitness', 'Fitness', false],
    [/\bCOSTCO\s+MEMBERSHIP\b/i, 'Costco Membership', 'Membership', false],
    [/\bCAA\b/i, 'CAA Membership', 'Membership', false],
    [/\bAAA\b/i, 'AAA Membership', 'Membership', false]
  ];

  // Explicit non-subscription merchants (coffee, groceries, dining, gas, retail, rideshare)
  const NON_SUBSCRIPTION_PATTERNS = [
    // Coffee & Fast Food & Dining
    /\bSTARBUCKS\b/i,
    /\bTIM\s*HORTONS?\b/i,
    /\bDUNKIN\b/i,
    /\bSECOND\s+CUP\b/i,
    /\bBLUE\s+BOTTLE\b/i,
    /\bPEET'?S\s+COFFEE\b/i,
    /\bMCDONALD'?S?\b/i,
    /\bBURGER\s+KING\b/i,
    /\bWENDY'?S\b/i,
    /\bSUBWAY\b/i,
    /\bCHIPOTLE\b/i,
    /\bCHICK-?FIL-?A\b/i,
    /\bKFC\b/i,
    /\bTACO\s+BELL\b/i,
    /\bPOPEYES\b/i,
    /\bDOMINO'?S\b/i,
    /\bPIZZA\s+HUT\b/i,
    /\bPANERA\b/i,
    /\bSWEETGREEN\b/i,
    /\bA&W\b/i,
    /\bHARVEY'?S\b/i,
    /\bFIVE\s+GUYS\b/i,
    /\bSHAKE\s+SHACK\b/i,
    /\b(?:COFFEE|CAFE|CAFFE|BAKERY|BISTRO|RESTAURANT|DINER|SUSHI|RAMEN|TAQUERIA|PIZZERIA|STEAKHOUSE|BREWERY|TAVERN|PUB|GRILL|BAR\s*&\s*GRILL|NOODLE|PHO|BAGEL|DONUT|DOUGHNUT|GELATO|ICE\s+CREAM)\b/i,

    // Groceries & Pharmacies
    /\bLOBLAWS?\b/i,
    /\bNO\s*FRILLS\b/i,
    /\bMETRO\s+(?:ONTARIO|GROCERY|SUPERMARKET|INC)?$/i,
    /\bSOBEYS\b/i,
    /\bFRESHCO\b/i,
    /\bFARM\s+BOY\b/i,
    /\bFOOD\s+BASICS\b/i,
    /\bREAL\s+CANADIAN\s+SUPERSTORE\b|\bRCSS\b|\bSUPERSTORE\b/i,
    /\bSAFEWAY\b/i,
    /\bSAVE[\s-]ON[\s-]FOODS\b/i,
    /\bT&T\s+SUPERMARKET\b/i,
    /\bWHOLE\s+FOODS\b/i,
    /\bTRADER\s+JOE'?S\b/i,
    /\bKROGER\b/i,
    /\bALDI\b/i,
    /\bPUBLIX\b/i,
    /\bWEGMANS\b/i,
    /\bALBERTSONS\b/i,
    /\bH-?E-?B\b/i,
    /\bSHOPPERS\s+DRUG\s+MART\b|\bSDM\b/i,
    /\bREXALL\b/i,
    /\bCVS\b/i,
    /\bWALGREENS\b/i,
    /\bRITE\s+AID\b/i,
    /\bBULK\s+BARN\b/i,
    /\b(?:GROCERY|SUPERMARKET|PRODUCE|BUTCHER|PHARMACY|DRUG\s+MART)\b/i,

    // Gas, Convenience & Transit
    /\bSHELL\b/i,
    /\bESSO\b/i,
    /\bPETRO[\s-]*CANADA\b/i,
    /\bCHEVRON\b/i,
    /\bEXXON\b|\bMOBIL\b/i,
    /\bSUNOCO\b/i,
    /\bULTRAMAR\b/i,
    /\bPIONEER\b/i,
    /\bCIRCLE\s*K\b/i,
    /\b7-?ELEVEN\b/i,
    /\bCOUCHE[\s-]TARD\b/i,
    /\bCOSTCO\s+GAS\b/i,
    /\b(?:GAS\s+BAR|FUEL|PETROLEUM|SERVICE\s+STATION)\b/i,
    /\bPRESTO\b|\bTTC\b|\bTRANSLINK\b|\bGO\s+TRANSIT\b|\bMTA\b|\bBART\b/i,
    /\b(?:PARKING|IMPARK|GREEN\s*P|PARKWHIZ)\b/i,

    // Rideshare & Food Delivery (single orders; memberships like Uber One / DashPass match SUBSCRIPTION_BRANDS first)
    /\bUBER\s*(?:TRIP|EATS|BV)?\b/i,
    /\bLYFT\b/i,
    /\bDOORDASH\b/i,
    /\bSKIPTHEDISHES\b/i,
    /\bGRUBHUB\b/i,
    /\bINSTACART\b/i,

    // Retail & General Merchandise
    /\bWAL-?MART\b/i,
    /\bTARGET\b/i,
    /\bCOSTCO\s+WHOLESALE\b|\bCOSTCO\b/i,
    /\bCANADIAN\s+TIRE\b/i,
    /\bHOME\s+DEPOT\b/i,
    /\bLOWE'?S\b/i,
    /\bRONA\b/i,
    /\bIKEA\b/i,
    /\bBEST\s+BUY\b/i,
    /\bDOLLARAMA\b|\bDOLLAR\s+TREE\b/i,
    /\bWINNERS\b|\bMARSHALLS\b|\bHOMESENSE\b|\bTJ\s*MAXX\b/i,
    /\bINDIGO\b|\bCHAPTERS\b/i,
    /\bSEPHORA\b/i,
    /\bUNIQLO\b|\bZARA\b|\bH&M\b|\bNIKE\b|\bLULULEMON\b|\bARITZIA\b|\bOLD\s+NAVY\b|\bGAP\b/i,
    /\bLCBO\b|\bBEER\s+STORE\b|\bSAQ\b|\bLIQUOR\b/i,
    /\bAMZN\s+MKTP\b|\bAMAZON\s+MKTP\b/i
  ];

  // Positive keyword clues for unknown merchants that aren't in the curated dictionary
  const SUBSCRIPTION_CLUE_RE =
    /\b(?:SUBSCRIPTION|DIGITAL\s+SUB|MEMBERSHIP|AUTOPAY|RECURRING|MONTHLY|ANNUAL|BI-?WEEKLY|PLAN|CLOUD|VPN|HOSTING|DOMAIN|INSURANCE|FITNESS|GYM|ATHLETIC|WIRELESS|MOBILE|INTERNET|TELECOM|HYDRO|ELECTRIC|WATER|GAS\s+BILL|UTILITY|SECURITY|NEWS|TIMES|JOURNAL|SOFTWARE|PRO\s+PLAN|PLUS\s+PLAN|PREMIUM|PATREON|STORAGE|STUDIO)\b/i;

  const BRAND_CASE_FIXES = [
    [/\bYoutube\b/g, 'YouTube'],
    [/\bNytimes\b/g, 'NYTimes'],
    [/\bGoodlife\b/g, 'GoodLife'],
    [/\bIcloud\b/g, 'iCloud'],
    [/\bItunes\b/g, 'iTunes'],
    [/\bPlaystation\b/g, 'PlayStation'],
    [/\bOpenai\b/g, 'OpenAI'],
    [/\bChatgpt\b/g, 'ChatGPT'],
    [/\bGithub\b/g, 'GitHub'],
    [/\bLinkedin\b/g, 'LinkedIn'],
    [/\bPaypal\b/g, 'PayPal'],
    [/\bOnedrive\b/g, 'OneDrive'],
    [/\bDoordash\b/g, 'DoorDash'],
    [/\bDashpass\b/g, 'DashPass'],
    [/\bClasspass\b/g, 'ClassPass'],
    [/\bNordvpn\b/g, 'NordVPN'],
    [/\bExpressvpn\b/g, 'ExpressVPN'],
    [/\b1password\b/gi, '1Password'],
    [/\bAws\b/g, 'AWS'],
    [/\bAt&t\b/gi, 'AT&T'],
    [/\bYmca\b/g, 'YMCA'],
    [/\bGeico\b/g, 'GEICO'],
    [/\bWsj\b/g, 'WSJ'],
    [/\bVpn\b/g, 'VPN'],
    [/\bTv\b/g, 'TV'],
    [/\bAi\b/g, 'AI']
  ];

  /**
   * Normalize a raw bank/card merchant descriptor into a canonical grouping key.
   * Strips payment prefixes, phone numbers, store/reference IDs, dates, and trailing city/province codes.
   */
  function normalizeMerchantKey(raw) {
    if (typeof raw !== 'string') return '';
    let s = raw.toUpperCase().trim();
    if (!s) return '';

    // Strip common bank transaction prefixes
    s = s.replace(
      /^(?:POS\s+PURCHASE|DEBIT\s+CARD\s+PURCHASE|VISA\s+DEBIT|RECURRING\s+(?:CARD\s+)?PAYMENT|PRE-?AUTHORIZED\s+DEBIT|PAD|ACH\s+(?:DEBIT|WITHDRAWAL)|ONLINE\s+PURCHASE|CHECKCARD\s+\d{0,4}|PURCHASE\s+AUTHORIZED\s+ON\s+\d{1,2}\/\d{1,2})\s*[-–—:]?\s*/i,
      ''
    );

    // Strip aggregator prefixes when followed by a specific sub-merchant (e.g., SQ *COFFEE, TST* RAMEN, PAYPAL *SPOTIFY)
    s = s.replace(/^(?:SQ\s*\*|TST\s*\*|SP\s*\*|SP\s+(?=[A-Z])|PAYPAL\s*\*|PP\s*\*)\s*/i, '');

    // Preserve well-known umbrella patterns before stripping punctuation
    if (/\bAPPLE(?:\.COM|\s+COM)?[\s/]+BILL\b/.test(s)) {
      return 'APPLE COM BILL';
    }
    if (/\bGOOGLE\s*\*?\s*SERVICES\b/.test(s)) {
      return 'GOOGLE SERVICES';
    }
    if (/\bGOOGLE\s*\*?\s*PLAY\b/.test(s)) {
      return 'GOOGLE PLAY';
    }
    if (/\bGOOGLE\s*\*?\s*YOUTUBE\b/.test(s)) {
      return 'YOUTUBE';
    }
    if (/\bGOOGLE\s*\*?\s*ONE\b|\bGOOGLE\s*\*?\s*STORAGE\b/.test(s)) {
      return 'GOOGLE ONE';
    }

    // Strip phone numbers (e.g., 800-555-1212, 1-888-555-0199, 866 712 7753, 8005551212)
    s = s.replace(/\b(?:\+?1[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}\b/g, ' ');

    // Strip URLs / domain TLDs (keep brand root, e.g., NETFLIX.COM -> NETFLIX)
    s = s.replace(/\bHTTPS?:\/\/\S+/g, ' ');
    s = s.replace(/\.(?:COM|CA|NET|ORG|IO|CO|US|UK|TV|APP|AI)\b/g, ' ');

    // Strip store / reference / order IDs (e.g., #1234, *AB12CD34, REF:9921, ID:8812, STORE 042)
    s = s.replace(/#[A-Z0-9-]+/g, ' ');
    s = s.replace(/\*[A-Z0-9-]*\d[A-Z0-9-]*/g, ' ');
    s = s.replace(/\b(?:REF|ID|AUTH|TXN|INV|ORDER|STORE|STR|UNIT|BRANCH|LOC)\s*[:#-]?\s*[A-Z0-9-]*\d[A-Z0-9-]*\b/g, ' ');
    // Strip standalone long digit codes (4+ digits) or alphanumeric transaction codes containing digits (length >= 6)
    s = s.replace(/\b(?=[A-Z0-9]{6,}\b)(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]+\b/g, ' ');
    s = s.replace(/\b\d{4,}\b/g, ' ');

    // Strip inline dates (MM/DD, YYYY-MM-DD)
    s = s.replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ');

    // Replace remaining separators (*, /, _, -, etc.) with spaces (preserve & and +)
    s = s.replace(/[^A-Z0-9&+ ]+/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();

    // Strip trailing country / province / state codes and known city names
    let tokens = s.split(' ').filter(Boolean);
    let trimmed = true;
    while (trimmed && tokens.length > 1) {
      trimmed = false;
      const last = tokens[tokens.length - 1];
      const lastTwo = tokens.length >= 2 ? tokens[tokens.length - 2] + ' ' + last : '';

      if (REGION_CODES.has(last)) {
        tokens.pop();
        trimmed = true;
      } else if (tokens.length > 2 && TRAILING_CITIES.has(lastTwo)) {
        tokens.pop();
        tokens.pop();
        trimmed = true;
      } else if (TRAILING_CITIES.has(last)) {
        tokens.pop();
        trimmed = true;
      }
    }

    // Strip trailing corporate / billing boilerplate for reliable grouping across statements
    const trailingNoise = new Set([
      'INC', 'CORP', 'CORPORATION', 'LTD', 'LIMITED', 'LLC', 'CO', 'PLC', 'ULC',
      'CANADA', 'AUTOPAY', 'RECURRING', 'ONLINE', 'BILLING', 'PAYMENT', 'PAYMENTS'
    ]);
    while (tokens.length > 1 && trailingNoise.has(tokens[tokens.length - 1])) {
      tokens.pop();
    }

    const result = tokens.join(' ').trim();
    return result || raw.toUpperCase().trim();
  }

  function isUmbrellaMerchant(normalizedKey) {
    if (!normalizedKey) return false;
    for (let i = 0; i < UMBRELLA_PATTERNS.length; i++) {
      if (UMBRELLA_PATTERNS[i].test(normalizedKey)) return true;
    }
    return false;
  }

  function matchKnownSubscription(text) {
    for (let i = 0; i < SUBSCRIPTION_BRANDS.length; i++) {
      const [regex, brand, category, variableBill] = SUBSCRIPTION_BRANDS[i];
      if (regex.test(text)) {
        return { brand, category, variableBill };
      }
    }
    return null;
  }

  function isExcludedMerchant(text) {
    for (let i = 0; i < NON_SUBSCRIPTION_PATTERNS.length; i++) {
      if (NON_SUBSCRIPTION_PATTERNS[i].test(text)) return true;
    }
    return false;
  }

  function cleanBrandName(raw, matchedBrand) {
    if (matchedBrand) return matchedBrand;

    let name = normalizeMerchantKey(raw);
    name = name.replace(
      /\b(?:CANADA|USA|INC|CORP|LTD|LLC|AUTOPAY|BI-?WEEKLY|MONTHLY|ANNUAL|DIGITAL\s+SUB|SUBSCRIPTION|MEMBERSHIP|BILLING|BILL|SERVICES|RECURRING|HOLDINGS)\b/gi,
      ' '
    );
    name = name.replace(/\s+/g, ' ').trim();
    if (!name) name = (raw || '').trim();

    // Title-case each word cleanly
    let titled = name
      .toLowerCase()
      .replace(/(^|[\s/-])([a-z])/g, (match, sep, ch) => sep + ch.toUpperCase());

    for (let i = 0; i < BRAND_CASE_FIXES.length; i++) {
      titled = titled.replace(BRAND_CASE_FIXES[i][0], BRAND_CASE_FIXES[i][1]);
    }

    return titled.trim() || raw.trim();
  }

  // Categories that default to self-serve billing management rather than email/chat negotiation
  const SELF_SERVE_CATEGORIES = new Set([
    'Streaming',
    'SaaS',
    'Cloud',
    'Gaming',
    'Digital Services',
    'Wellness',
    'Membership'
  ]);

  // Official billing/account links, concise cancel steps, and action_mode overrides by canonical brand
  const BRAND_ACTION_INFO = {
    // Self-serve streaming & media
    Netflix: {
      action_mode: 'self_serve',
      manage_url: 'https://www.netflix.com/account',
      cancel_steps: 'Open your Netflix Account page, select Membership, and click Cancel Membership.'
    },
    Spotify: {
      action_mode: 'self_serve',
      manage_url: 'https://www.spotify.com/account/subscription/',
      cancel_steps: 'Sign in to your Spotify Account page, open Your Plan, and choose Cancel Plan.'
    },
    'YouTube Premium': {
      action_mode: 'self_serve',
      manage_url: 'https://www.youtube.com/paid_memberships',
      cancel_steps: 'Open Paid Memberships, click Manage Membership next to YouTube Premium, and select Deactivate.'
    },
    'YouTube TV': {
      action_mode: 'self_serve',
      manage_url: 'https://tv.youtube.com/settings/subscriptions',
      cancel_steps: 'Open YouTube TV Settings → Membership, click Manage, and choose Pause or Cancel.'
    },
    'Disney+': {
      action_mode: 'self_serve',
      manage_url: 'https://www.disneyplus.com/account',
      cancel_steps: 'Open your Disney+ Account page, select your active subscription, and click Cancel Subscription.'
    },
    Crave: {
      action_mode: 'self_serve',
      manage_url: 'https://www.crave.ca/en/manage-account',
      cancel_steps: 'Sign in to Manage Account on Crave, open Subscriptions, and choose Cancel Subscription.'
    },
    Apple: {
      action_mode: 'self_serve',
      manage_url: 'https://apps.apple.com/account/subscriptions',
      cancel_steps: 'Open Apple Subscriptions or go to Settings → Apple Account → Subscriptions on iPhone/Mac.'
    },
    'iCloud+': {
      action_mode: 'self_serve',
      manage_url: 'https://apps.apple.com/account/subscriptions',
      cancel_steps: 'Open Settings → Apple Account → iCloud → Manage Plan on iPhone/Mac (or manage via Apple Subscriptions).'
    },
    'Apple TV+': {
      action_mode: 'self_serve',
      manage_url: 'https://apps.apple.com/account/subscriptions',
      cancel_steps: 'Open Apple Subscriptions or go to Settings → Apple Account → Subscriptions on iPhone/Mac.'
    },
    'Apple Music': {
      action_mode: 'self_serve',
      manage_url: 'https://apps.apple.com/account/subscriptions',
      cancel_steps: 'Open Apple Subscriptions or go to Settings → Apple Account → Subscriptions on iPhone/Mac.'
    },
    'Apple One': {
      action_mode: 'self_serve',
      manage_url: 'https://apps.apple.com/account/subscriptions',
      cancel_steps: 'Open Apple Subscriptions or go to Settings → Apple Account → Subscriptions on iPhone/Mac.'
    },
    Hulu: {
      action_mode: 'self_serve',
      manage_url: 'https://secure.hulu.com/account',
      cancel_steps: 'Open your Hulu Account page, scroll to Your Subscription, and click Cancel.'
    },
    Max: {
      action_mode: 'self_serve',
      manage_url: 'https://auth.max.com/subscription',
      cancel_steps: 'Open Max Subscription settings and select Cancel Your Subscription.'
    },
    'Paramount+': {
      action_mode: 'self_serve',
      manage_url: 'https://www.paramountplus.com/account/',
      cancel_steps: 'Open Paramount+ Account settings and click Cancel Subscription near the bottom.'
    },
    Peacock: {
      action_mode: 'self_serve',
      manage_url: 'https://www.peacocktv.com/account/plans',
      cancel_steps: 'Open Peacock Plans & Payment and select Change or Cancel Plan.'
    },
    Crunchyroll: {
      action_mode: 'self_serve',
      manage_url: 'https://www.crunchyroll.com/account/membership',
      cancel_steps: 'Open Crunchyroll Membership Info and click Cancel Membership.'
    },
    Audible: {
      action_mode: 'self_serve',
      manage_url: 'https://www.audible.com/account/overview',
      cancel_steps: 'Open Audible Account Details and click Cancel Membership under your active plan.'
    },
    'Kindle Unlimited': {
      action_mode: 'self_serve',
      manage_url: 'https://www.amazon.com/kindle-dbs/hz/my-items',
      cancel_steps: 'Open Manage Your Kindle Unlimited Membership on Amazon and click Cancel Membership.'
    },
    Tidal: {
      action_mode: 'self_serve',
      manage_url: 'https://account.tidal.com/subscription',
      cancel_steps: 'Open your TIDAL Subscription page and select Cancel My Subscription.'
    },
    SiriusXM: {
      action_mode: 'contact',
      manage_url: 'https://care.siriusxm.com/'
    },
    'Prime Video': {
      action_mode: 'self_serve',
      manage_url: 'https://www.amazon.com/gp/video/settings/channels',
      cancel_steps: 'Open Prime Video Account & Settings → Channels / Your Account to cancel add-ons or Prime.'
    },
    'Amazon Prime': {
      action_mode: 'self_serve',
      manage_url: 'https://www.amazon.com/mc',
      cancel_steps: 'Open Amazon Prime Membership, choose Update, Cancel and More, and click End Membership.'
    },
    DAZN: {
      action_mode: 'self_serve',
      manage_url: 'https://www.dazn.com/myaccount/subscription',
      cancel_steps: 'Open DAZN My Account → Subscription and click Cancel Subscription.'
    },
    Twitch: {
      action_mode: 'self_serve',
      manage_url: 'https://www.twitch.tv/subscriptions',
      cancel_steps: 'Open Twitch Subscriptions, click the gear icon next to a plan, and choose Don\'t Renew.'
    },
    Patreon: {
      action_mode: 'self_serve',
      manage_url: 'https://www.patreon.com/settings/memberships',
      cancel_steps: 'Open Patreon Settings → Active Memberships, select the creator, and click Cancel Membership.'
    },
    Substack: {
      action_mode: 'self_serve',
      manage_url: 'https://substack.com/settings',
      cancel_steps: 'Open Substack Settings → Subscriptions, choose the publication, and click Cancel Subscription.'
    },
    Medium: {
      action_mode: 'self_serve',
      manage_url: 'https://medium.com/me/settings/membership',
      cancel_steps: 'Open Medium Settings → Membership and click Cancel Membership.'
    },

    // Self-serve SaaS, AI, Cloud & Gaming
    ChatGPT: {
      action_mode: 'self_serve',
      manage_url: 'https://chatgpt.com/#settings/Subscription',
      cancel_steps: 'Open ChatGPT Settings → Subscription, click Manage, and choose Cancel Plan.'
    },
    Claude: {
      action_mode: 'self_serve',
      manage_url: 'https://claude.ai/settings/billing',
      cancel_steps: 'Open Claude Settings → Billing and click Cancel Plan under your active subscription.'
    },
    Cursor: {
      action_mode: 'self_serve',
      manage_url: 'https://www.cursor.com/settings',
      cancel_steps: 'Open Cursor Settings → Billing, click Manage Subscription, and choose Cancel Plan.'
    },
    GitHub: {
      action_mode: 'self_serve',
      manage_url: 'https://github.com/settings/billing/plans',
      cancel_steps: 'Open GitHub Billing & Plans and downgrade to Free or cancel active add-ons.'
    },
    Figma: {
      action_mode: 'self_serve',
      manage_url: 'https://www.figma.com/files/team/billing',
      cancel_steps: 'Open Figma Admin → Billing to remove paid seats or downgrade to the Starter plan.'
    },
    Notion: {
      action_mode: 'self_serve',
      manage_url: 'https://www.notion.so/my-account',
      cancel_steps: 'Open Notion Settings → Billing and click Downgrade to Free.'
    },
    Slack: {
      action_mode: 'self_serve',
      manage_url: 'https://slack.com/intl/en/help/articles/218915077',
      cancel_steps: 'Open Slack Workspace Settings → Billing to downgrade your workspace to the Free plan.'
    },
    Zoom: {
      action_mode: 'self_serve',
      manage_url: 'https://zoom.us/billing',
      cancel_steps: 'Sign in to Zoom Account Management → Billing and click Cancel Plan.'
    },
    Adobe: {
      action_mode: 'self_serve',
      manage_url: 'https://account.adobe.com/plans',
      cancel_steps: 'Open Adobe Account → Plans, select Manage Plan, and click Cancel Your Plan.'
    },
    'Microsoft 365': {
      action_mode: 'self_serve',
      manage_url: 'https://account.microsoft.com/services',
      cancel_steps: 'Open Microsoft Services & Subscriptions, click Manage next to Microsoft 365, and choose Cancel.'
    },
    Microsoft: {
      action_mode: 'self_serve',
      manage_url: 'https://account.microsoft.com/services',
      cancel_steps: 'Open Microsoft Services & Subscriptions, select your active plan, and turn off recurring billing.'
    },
    Xbox: {
      action_mode: 'self_serve',
      manage_url: 'https://account.microsoft.com/services',
      cancel_steps: 'Open Microsoft Services & Subscriptions, select Xbox Game Pass, and click Cancel Subscription.'
    },
    PlayStation: {
      action_mode: 'self_serve',
      manage_url: 'https://www.playstation.com/acct/management',
      cancel_steps: 'Open PlayStation Account Management → Subscription and select Cancel Subscription.'
    },
    Nintendo: {
      action_mode: 'self_serve',
      manage_url: 'https://accounts.nintendo.com/shop/subscription',
      cancel_steps: 'Open Nintendo Account → Shop Menu → Nintendo Switch Online and turn off automatic renewal.'
    },
    'Google Services': {
      action_mode: 'self_serve',
      manage_url: 'https://play.google.com/store/account/subscriptions',
      cancel_steps: 'Open Google Play Subscriptions, select the billed app or service, and click Cancel Subscription.'
    },
    'Google One': {
      action_mode: 'self_serve',
      manage_url: 'https://one.google.com/settings',
      cancel_steps: 'Open Google One Settings and choose Cancel Membership (or manage via Google Play Subscriptions).'
    },
    'Google Workspace': {
      action_mode: 'self_serve',
      manage_url: 'https://admin.google.com/ac/billing/subscriptions',
      cancel_steps: 'Sign in to Google Admin Console → Billing → Subscriptions to cancel or downgrade.'
    },
    Dropbox: {
      action_mode: 'self_serve',
      manage_url: 'https://www.dropbox.com/account/plan',
      cancel_steps: 'Open Dropbox Settings → Plan and click Cancel Plan at the bottom of the page.'
    },
    '1Password': {
      action_mode: 'self_serve',
      manage_url: 'https://my.1password.com/billing',
      cancel_steps: 'Open 1Password Billing in your browser and select Cancel Subscription or Freeze Account.'
    },
    Bitwarden: {
      action_mode: 'self_serve',
      manage_url: 'https://vault.bitwarden.com/#/settings/subscription',
      cancel_steps: 'Open Bitwarden Web Vault → Billing → Subscription and choose Cancel Subscription.'
    },
    Proton: {
      action_mode: 'self_serve',
      manage_url: 'https://account.proton.me/u/0/mail/dashboard',
      cancel_steps: 'Open Proton Account Dashboard → Subscription and downgrade to the Free plan.'
    },
    NordVPN: {
      action_mode: 'self_serve',
      manage_url: 'https://my.nordaccount.com/billing/subscriptions/',
      cancel_steps: 'Open Nord Account → Billing → Subscriptions, click Manage, and cancel auto-renewal.'
    },
    ExpressVPN: {
      action_mode: 'self_serve',
      manage_url: 'https://www.expressvpn.com/subscriptions',
      cancel_steps: 'Open ExpressVPN My Subscription and turn off automatic renewal.'
    },
    'Mullvad VPN': {
      action_mode: 'self_serve',
      manage_url: 'https://mullvad.net/account',
      cancel_steps: 'Sign in to your Mullvad Account page and stop recurring subscription payments.'
    },
    Surfshark: {
      action_mode: 'self_serve',
      manage_url: 'https://my.surfshark.com/account/subscription',
      cancel_steps: 'Open Surfshark Account → Subscription and select Cancel Renewal.'
    },
    Canva: {
      action_mode: 'self_serve',
      manage_url: 'https://www.canva.com/settings/billing-and-plans',
      cancel_steps: 'Open Canva Settings → Billing & Plans and click Cancel Subscription.'
    },
    Grammarly: {
      action_mode: 'self_serve',
      manage_url: 'https://account.grammarly.com/subscription',
      cancel_steps: 'Open Grammarly Account → Subscription and click Cancel Subscription at the bottom.'
    },
    LinkedIn: {
      action_mode: 'self_serve',
      manage_url: 'https://www.linkedin.com/mypreferences/d/manage-subscription',
      cancel_steps: 'Open LinkedIn Premium Settings → Manage Subscription and click Cancel Subscription.'
    },
    Duolingo: {
      action_mode: 'self_serve',
      manage_url: 'https://www.duolingo.com/settings/plus',
      cancel_steps: 'Open Duolingo Settings → Manage Subscription (or Apple/Google Play if billed on mobile).'
    },
    Headspace: {
      action_mode: 'self_serve',
      manage_url: 'https://www.headspace.com/subscription/manage',
      cancel_steps: 'Open Headspace Subscription Management and turn off auto-renewal.'
    },
    Calm: {
      action_mode: 'self_serve',
      manage_url: 'https://www.calm.com/profile/manage-subscription',
      cancel_steps: 'Open Calm Profile → Manage Subscription and click Cancel Subscription.'
    },
    Peloton: {
      action_mode: 'self_serve',
      manage_url: 'https://members.onepeloton.com/preferences/subscriptions',
      cancel_steps: 'Open Peloton Preferences → Subscriptions and choose Cancel Subscription.'
    },
    ClassPass: {
      action_mode: 'self_serve',
      manage_url: 'https://classpass.com/account/settings',
      cancel_steps: 'Open ClassPass Account Settings → Manage Plan to pause or cancel membership.'
    },
    Strava: {
      action_mode: 'self_serve',
      manage_url: 'https://www.strava.com/settings/account',
      cancel_steps: 'Open Strava Settings → My Account and click Cancel Subscription.'
    },
    WHOOP: {
      action_mode: 'self_serve',
      manage_url: 'https://app.whoop.com/membership',
      cancel_steps: 'Open WHOOP Membership settings in your browser and select Cancel Membership.'
    },
    Oura: {
      action_mode: 'self_serve',
      manage_url: 'https://membership.ouraring.com/',
      cancel_steps: 'Open the Oura Membership Hub and select Cancel Membership.'
    },
    'Uber One': {
      action_mode: 'self_serve',
      manage_url: 'https://www.uber.com/us/en/u/uber-one/',
      cancel_steps: 'Open the Uber app → Account → Uber One → Manage Membership and tap End Membership.'
    },
    DashPass: {
      action_mode: 'self_serve',
      manage_url: 'https://www.doordash.com/consumer/dashpass/',
      cancel_steps: 'Open DoorDash Account → Manage DashPass and select End Subscription.'
    },
    'Instacart+': {
      action_mode: 'self_serve',
      manage_url: 'https://www.instacart.com/store/account/instacart-plus',
      cancel_steps: 'Open Instacart Account → Instacart+ and click Cancel Membership.'
    },
    'Costco Membership': {
      action_mode: 'self_serve',
      manage_url: 'https://www.costco.com/AccountInformationView',
      cancel_steps: 'Open Costco Account Details → Renew Membership to turn off automatic renewal.'
    },

    // Contact / negotiable brands with official account links
    'Rogers Wireless': { action_mode: 'contact', manage_url: 'https://www.rogers.com/consumer/self-serve/overview' },
    Rogers: { action_mode: 'contact', manage_url: 'https://www.rogers.com/consumer/self-serve/overview' },
    'Bell Mobility': { action_mode: 'contact', manage_url: 'https://mybell.bell.ca/' },
    Bell: { action_mode: 'contact', manage_url: 'https://mybell.bell.ca/' },
    'Telus Mobility': { action_mode: 'contact', manage_url: 'https://www.telus.com/my-telus' },
    Telus: { action_mode: 'contact', manage_url: 'https://www.telus.com/my-telus' },
    Fido: { action_mode: 'contact', manage_url: 'https://www.fido.ca/pages/#/my-account' },
    Koodo: { action_mode: 'contact', manage_url: 'https://www.koodomobile.com/my-account' },
    'Virgin Plus': { action_mode: 'contact', manage_url: 'https://myaccount.virginplus.ca/' },
    'Freedom Mobile': { action_mode: 'contact', manage_url: 'https://myaccount.freedommobile.ca/' },
    Shaw: { action_mode: 'contact', manage_url: 'https://my.shaw.ca/' },
    Verizon: { action_mode: 'contact', manage_url: 'https://www.verizon.com/digital/nsa/secure/ui/acct/overview' },
    'AT&T': { action_mode: 'contact', manage_url: 'https://www.att.com/acctmgmt/overview' },
    'T-Mobile': { action_mode: 'contact', manage_url: 'https://www.t-mobile.com/account/dashboard' },
    Xfinity: { action_mode: 'contact', manage_url: 'https://customer.xfinity.com/' },
    'GoodLife Fitness': { action_mode: 'contact', manage_url: 'https://www.goodlifefitness.com/member-portal.html' },
    'LA Fitness': { action_mode: 'contact', manage_url: 'https://www.lafitness.com/Pages/Account.aspx' },
    Equinox: { action_mode: 'contact', manage_url: 'https://www.equinox.com/account' },
    'Planet Fitness': { action_mode: 'contact', manage_url: 'https://www.planetfitness.com/my-account' },
    NYTimes: { action_mode: 'contact', manage_url: 'https://myaccount.nytimes.com/seg/subscription' },
    'Washington Post': { action_mode: 'contact', manage_url: 'https://www.washingtonpost.com/subscribe/signin/' },
    'Wall Street Journal': { action_mode: 'contact', manage_url: 'https://customercenter.wsj.com/' },
    'The Economist': { action_mode: 'contact', manage_url: 'https://myaccount.economist.com/' },
    'The Globe and Mail': { action_mode: 'contact', manage_url: 'https://www.theglobeandmail.com/myaccount/' },
    ADT: { action_mode: 'contact', manage_url: 'https://www.adt.com/myadt' },
    'CAA Membership': { action_mode: 'contact', manage_url: 'https://www.caa.ca/my-account/' },
    'AAA Membership': { action_mode: 'contact', manage_url: 'https://www.aaa.com/' }
  };

  function resolveActionMetadata(brandName, category) {
    const info = BRAND_ACTION_INFO[brandName] || null;
    const actionMode =
      info && info.action_mode
        ? info.action_mode
        : SELF_SERVE_CATEGORIES.has(category)
          ? 'self_serve'
          : 'contact';

    const manageUrl = info && info.manage_url ? info.manage_url : null;
    let cancelSteps = info && info.cancel_steps ? info.cancel_steps : null;

    if (actionMode === 'self_serve' && !cancelSteps) {
      cancelSteps =
        'Sign in to your ' +
        brandName +
        ' account billing or subscription settings and turn off auto-renewal before your next billing date.';
    }

    return {
      actionMode,
      manageUrl,
      cancelSteps
    };
  }

  /**
   * Deterministically classify whether a recurring candidate is a genuine subscription/bill.
   * Combines curated subscription/exclusion dictionaries with cadence & amount-consistency scoring.
   */
  function classifyCandidate(candidate) {
    const rawName = candidate.rawName || '';
    const normalizedKey = candidate.normalizedKey || normalizeMerchantKey(rawName);
    const searchText = rawName + ' ' + normalizedKey;

    // 1. Check curated known subscriptions first (handles Uber One vs Uber, DashPass vs DoorDash, Costco Membership vs Costco)
    const knownSub = matchKnownSubscription(searchText);
    if (knownSub) {
      const actionMeta = resolveActionMetadata(knownSub.brand, knownSub.category);
      return {
        isSubscription: true,
        cleanName: knownSub.brand,
        category: knownSub.category,
        variableBill: knownSub.variableBill,
        actionMode: actionMeta.actionMode,
        manageUrl: actionMeta.manageUrl,
        cancelSteps: actionMeta.cancelSteps,
        confidence: 0.95
      };
    }

    // 2. Check explicit non-subscription exclusion list (coffee, groceries, dining, gas, retail, rideshare)
    if (isExcludedMerchant(searchText)) {
      return {
        isSubscription: false,
        cleanName: cleanBrandName(rawName),
        category: 'Excluded',
        variableBill: false,
        actionMode: 'contact',
        manageUrl: null,
        cancelSteps: null,
        confidence: 0.95
      };
    }

    // 3. Deterministic scoring for unknown recurring merchants
    let score = 0;
    const count = candidate.chargeCount || 0;
    const cadenceScore = candidate.cadenceScore || 0; // 0..1
    const amountCv = candidate.amountCv != null ? candidate.amountCv : 1;
    const hasStableTiers = Boolean(candidate.hasStableTiers);
    const hasSubClue = SUBSCRIPTION_CLUE_RE.test(searchText);

    if (hasSubClue) score += 0.45;
    if (cadenceScore >= 0.85) score += 0.35;
    else if (cadenceScore >= 0.7) score += 0.2;

    if (hasStableTiers || amountCv <= 0.03) score += 0.45;
    else if (amountCv <= 0.12) score += 0.25;
    else if (amountCv <= 0.25) score += 0.1;
    else score -= 0.35;

    if (count >= 3) score += 0.15;
    if (count >= 4) score += 0.1;

    // Require strong evidence for 2-charge unknown merchants to prevent false retail matches
    const threshold = count === 2 && !hasSubClue ? 0.78 : 0.65;

    return {
      isSubscription: score >= threshold,
      cleanName: cleanBrandName(rawName),
      category: hasSubClue ? 'Recurring Bill' : 'Subscription',
      variableBill: false,
      actionMode: 'contact',
      manageUrl: null,
      cancelSteps: null,
      confidence: Math.max(0, Math.min(1, score))
    };
  }

  const Classifier = {
    normalizeMerchantKey,
    isUmbrellaMerchant,
    matchKnownSubscription,
    isExcludedMerchant,
    cleanBrandName,
    resolveActionMetadata,
    classifyCandidate
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Classifier;
  }
  globalScope.Trace = globalScope.Trace || {};
  globalScope.Trace.Classifier = Classifier;
})(typeof window !== 'undefined' ? window : globalThis);
