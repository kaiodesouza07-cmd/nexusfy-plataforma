export type Provider = 'mercado_livre' | 'shopee'

export const PLANS = [
  {
    slug: 'mensal',
    name: 'Mensal',
    badge: 'Para começar',
    price: '197,00',
    pricePrefix: 'R$ ',
    priceSuffix: ' /mês',
    subline: '',
    storesLimit: 3,
    checkoutUrl:
      'https://checkout.wiven.com.br/checkout/cmx8fnxo2011j01os3uz45gpx?code=x06co8n&offer=3FYW0YC',
    highlights: [
      'Até 3 lojas com link próprio',
      'Mercado Livre e Shopee',
      'Links com a sua tag de afiliado',
      'Produtos validados e Meus produtos',
      'Logo e banner com IA',
      'Grupos de Facebook e WhatsApp',
      'Scripts de mensagem prontos',
      'Dashboard de resultados',
      'Use no celular e no notebook',
      'Comunidade e suporte por e-mail',
    ],
    featured: false,
  },
  {
    slug: 'vitalicio',
    name: 'Vitalício',
    badge: 'Mais escolhido',
    price: '24,75',
    pricePrefix: '12x de R$ ',
    priceSuffix: '',
    subline: 'ou R$ 297,00 à vista · pagamento único',
    storesLimit: 10,
    checkoutUrl:
      'https://checkout.wiven.com.br/checkout/cmx8fnxo2011j01os3uz45gpx?code=x06co8n&offer=FA3PZH9',
    highlights: [
      'Até 10 lojas com link próprio',
      'Tudo do Mensal',
      'Grupos de Facebook e WhatsApp',
      'Links com a sua tag de afiliado',
      'Mais gerações de logo e banner com IA',
      'Atualizações sem custo extra',
      'Suporte prioritário',
      'Sem mensalidade',
    ],
    featured: true,
  },
] as const

export const STEPS = [
  {
    number: '01',
    title: 'Conecte os fornecedores',
    body: 'Ligue suas contas de afiliado do Mercado Livre e da Shopee. Os links já saem com a sua identificação.',
  },
  {
    number: '02',
    title: 'Escolha produtos validados',
    body: 'Navegue por produtos em alta, filtre por categoria e comissão e guarde em Meus produtos.',
  },
  {
    number: '03',
    title: 'Monte sua loja',
    body: 'Dê um nome, escolha o tema e deixe a IA criar o logo e o banner.',
  },
  {
    number: '04',
    title: 'Coloque no ar',
    body: 'Uma conferência rápida e a loja ganha link próprio para compartilhar.',
  },
  {
    number: '05',
    title: 'Divulgue',
    body: 'Mensagens e artes prontas para grupos de WhatsApp e Facebook. Quem publica é você.',
  },
] as const

export const FEATURES = [
  {
    title: 'Produtos validados',
    body: 'Itens que já vendem, com filtros por categoria, preço e comissão.',
    span: 2,
    brand: false,
  },
  {
    title: 'Logo e banner com IA',
    body: 'Identidade visual pronta para sua loja em segundos.',
    span: 1,
    brand: true,
  },
  {
    title: 'Scripts de mensagem',
    body: 'Textos prontos para grupos, com seu link de afiliado.',
    span: 1,
    brand: true,
  },
  {
    title: 'Dashboard de resultados',
    body: 'Acompanhe cliques e lojas no ar num só painel, no celular ou notebook.',
    span: 2,
    brand: false,
  },
] as const

export const FAQS = [
  {
    q: 'Preciso ter estoque?',
    a: 'Não. Você divulga produtos do Mercado Livre e da Shopee como afiliado; eles cuidam do estoque e da entrega.',
  },
  {
    q: 'Ser afiliado tem custo?',
    a: 'O cadastro nos programas oficiais é gratuito. A gente mostra o passo a passo.',
  },
  {
    q: 'Posso trocar de plano depois?',
    a: 'Sim, você pode migrar do Mensal para o Vitalício quando quiser.',
  },
  {
    q: 'Funciona no celular?',
    a: 'Sim. Use no celular e no notebook.',
  },
] as const

// Produtos do preview público da página de referência ("Casa Esperta").
// São itens do catálogo interno de demonstração, não dados ao vivo dos marketplaces.
export const SEED_PRODUCTS = [
  {
    marketplace: 'ML',
    external_id: 'preview-air-fryer-4l',
    title: 'Air fryer 4L',
    category: 'Casa e Cozinha',
    price_cents: 38990,
    commission_pct: 8.5,
    image_url: '/assets/air-fryer.jpg',
    url: 'https://www.mercadolivre.com.br/',
    rating: 4.8,
    sales_count: 1240,
    description: 'Fritadeira elétrica sem óleo de 4 litros, ideal para receitas rápidas e crocantes.',
  },
  {
    marketplace: 'SHOPEE',
    external_id: 'preview-garrafa-termica',
    title: 'Garrafa térmica',
    category: 'Casa e Cozinha',
    price_cents: 8990,
    commission_pct: 12.0,
    image_url: '/assets/bottle.jpg',
    url: 'https://shopee.com.br/',
    rating: 4.7,
    sales_count: 890,
    description: 'Garrafa térmica isolada para manter bebidas quentes ou frias por horas.',
  },
  {
    marketplace: 'ML',
    external_id: 'preview-carregador-turbo',
    title: 'Carregador turbo',
    category: 'Eletrônicos',
    price_cents: 12990,
    commission_pct: 10.0,
    image_url: '/assets/charger.jpg',
    url: 'https://www.mercadolivre.com.br/',
    rating: 4.6,
    sales_count: 2100,
    description: 'Carregador rápido compatível com smartphones e tablets, com proteção contra sobrecarga.',
  },
] as const

export const CATEGORIES = [
  'Casa e Cozinha',
  'Eletrônicos',
  'Beleza e Cuidados',
  'Moda e Acessórios',
  'Esporte e Lazer',
  'Pet',
  'Infantil',
  'Outros',
] as const

export const PROVIDER_INFO: Record<
  Provider,
  {
    name: string
    logo: string
    authUrl: string
    tokenUrl: string
    scopes: string[]
    env: { clientId: string; clientSecret: string; redirectUri: string }
    docs: string
    affiliateDocs: string
  }
> = {
  mercado_livre: {
    name: 'Mercado Livre',
    logo: '/assets/mercado-livre-logo.jpeg',
    authUrl: 'https://auth.mercadolivre.com.br/authorization',
    tokenUrl: 'https://api.mercadolibre.com/oauth/token',
    scopes: ['read', 'write'],
    env: {
      clientId: 'ML_CLIENT_ID',
      clientSecret: 'ML_CLIENT_SECRET',
      redirectUri: 'ML_REDIRECT_URI',
    },
    docs: 'https://developers.mercadolivre.com.br/devcenter/pt_BR/article/autorizacao-e-oauth',
    affiliateDocs: 'https://developers.mercadolivre.com.br/devcenter/pt_BR/article/programa-de-afiliados',
  },
  shopee: {
    name: 'Shopee',
    logo: '/assets/shopee-logo.webp',
    authUrl: 'https://partner.shopeemobile.com/api/v2/shop/auth_partner',
    tokenUrl: 'https://partner.shopeemobile.com/api/v2/access_token',
    scopes: ['shop:read', 'product:read'],
    env: {
      clientId: 'SHOPEE_PARTNER_ID',
      clientSecret: 'SHOPEE_PARTNER_KEY',
      redirectUri: 'SHOPEE_REDIRECT_URI',
    },
    docs: 'https://open.shopee.com/documents?module=87&type=1&id=496',
    affiliateDocs: 'https://shopee.com.br/affiliate-program',
  },
}

export const formatBRL = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
