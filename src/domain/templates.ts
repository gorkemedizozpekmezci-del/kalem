/**
 * Starting points for common kinds of work. Prices are 0 on purpose: a made-up market price would
 * be misleading, and the send check points out every line that still has none. Quantities are
 * examples.
 */
import type { Language, LineItem, Quote } from './quote';

export const TEMPLATE_IDS = ['web', 'design', 'consulting'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

/** Both languages side by side, so that a template cannot be translated only in part. */
type Text = Record<Language, string>;
const text = (tr: string, en: string): Text => ({ tr, en });

interface TemplateItem {
  title: Text;
  description?: Text;
  unit: LineItem['unit'];
  quantity: number;
  optional?: true;
}
interface Template {
  title: Text;
  sections: { title: Text; items: TemplateItem[] }[];
  milestones: {
    title: Text;
    startOffsetDays: number;
    durationDays: number;
    deliverables: Text[];
  }[];
  /** `milestone` is an index into `milestones`; without one, the stage is due on acceptance. */
  stages: { label: Text; share: number; milestone?: number }[];
  terms: Text[];
}

const VAT_TERM = text(
  'Kalem fiyatlarına KDV dahil değildir; KDV toplamda ayrıca gösterilir.',
  'Line prices exclude VAT, which is shown separately in the totals.',
);
const SCOPE_TERM = text(
  'Bu teklifte yer almayan işler ayrıca fiyatlandırılır ve onayınızla başlar.',
  'Work not listed in this quote is priced separately and starts with your approval.',
);

const TEMPLATES: Record<TemplateId, Template> = {
  web: {
    title: text('Web sitesi geliştirme', 'Website development'),
    sections: [
      {
        title: text('Keşif ve tasarım', 'Discovery and design'),
        items: [
          {
            title: text('Keşif çalıştayı', 'Discovery workshop'),
            description: text(
              'Hedefler, hedef kitle, sayfa listesi ve teknik gereksinimler birlikte netleştirilir.',
              'We agree on goals, audience, page list and technical requirements.',
            ),
            unit: 'day',
            quantity: 1,
          },
          { title: text('Arayüz tasarımı', 'Interface design'), unit: 'hour', quantity: 40 },
        ],
      },
      {
        title: text('Geliştirme', 'Development'),
        items: [
          { title: text('Ön yüz geliştirme', 'Front-end development'), unit: 'hour', quantity: 60 },
          {
            title: text('İçerik yönetim sistemi', 'Content management system'),
            description: text(
              'Metin ve görselleri kendiniz güncelleyebileceğiniz yönetim ekranı.',
              'An admin area where you can update text and images yourself.',
            ),
            unit: 'hour',
            quantity: 30,
          },
          { title: text('Test ve düzeltmeler', 'Testing and fixes'), unit: 'hour', quantity: 16 },
        ],
      },
      {
        title: text('Yayın', 'Launch'),
        items: [
          {
            title: text('Yayına alma ve kullanım eğitimi', 'Launch and user training'),
            unit: 'fixed',
            quantity: 1,
          },
          {
            title: text('Temel SEO kurulumu', 'Basic SEO setup'),
            unit: 'fixed',
            quantity: 1,
            optional: true,
          },
          {
            title: text('Bakım ve destek (aylık)', 'Maintenance and support (monthly)'),
            unit: 'fixed',
            quantity: 3,
            optional: true,
          },
        ],
      },
    ],
    milestones: [
      {
        title: text('Tasarım onayı', 'Design approval'),
        startOffsetDays: 0,
        durationDays: 10,
        deliverables: [
          text('Sayfa listesi', 'Page list'),
          text('Masaüstü ve mobil tasarımlar', 'Desktop and mobile designs'),
        ],
      },
      {
        title: text('Test sürümü', 'Test version'),
        startOffsetDays: 10,
        durationDays: 20,
        deliverables: [text('İncelemeye açık çalışan site', 'Working site, ready for review')],
      },
      {
        title: text('Yayın', 'Launch'),
        startOffsetDays: 30,
        durationDays: 5,
        deliverables: [
          text('Yayındaki site', 'Live site'),
          text('Kullanım kılavuzu', 'User guide'),
        ],
      },
    ],
    stages: [
      { label: text('Peşinat', 'Deposit'), share: 40 },
      { label: text('Tasarım onayı', 'Design approval'), share: 30, milestone: 0 },
      { label: text('Yayın', 'Launch'), share: 30, milestone: 2 },
    ],
    terms: [
      VAT_TERM,
      text(
        'Tasarım aşamasına iki revizyon turu dahildir.',
        'The design phase includes two rounds of revisions.',
      ),
      text(
        'Alan adı, barındırma ve üçüncü taraf lisans ücretleri dahil değildir.',
        'Domain, hosting and third-party license fees are not included.',
      ),
      SCOPE_TERM,
    ],
  },
  design: {
    title: text('UI/UX tasarımı', 'UI/UX design'),
    sections: [
      {
        title: text('Araştırma', 'Research'),
        items: [
          { title: text('Kullanıcı görüşmesi', 'User interview'), unit: 'fixed', quantity: 5 },
          { title: text('Bulgu raporu', 'Findings report'), unit: 'day', quantity: 2 },
        ],
      },
      {
        title: text('Tasarım', 'Design'),
        items: [
          {
            title: text(
              'Bilgi mimarisi ve kullanıcı akışları',
              'Information architecture and flows',
            ),
            unit: 'day',
            quantity: 3,
          },
          { title: text('Tel kafesler', 'Wireframes'), unit: 'day', quantity: 4 },
          { title: text('Arayüz tasarımı', 'Interface design'), unit: 'day', quantity: 8 },
          {
            title: text('Tıklanabilir prototip', 'Clickable prototype'),
            unit: 'day',
            quantity: 2,
          },
          {
            title: text('Kullanılabilirlik testi', 'Usability test'),
            description: text(
              'Beş katılımcıyla test, bulgular ve önerilen düzeltmeler.',
              'A test with five participants, with findings and suggested fixes.',
            ),
            unit: 'fixed',
            quantity: 1,
            optional: true,
          },
          {
            title: text('Tasarım sistemi dokümantasyonu', 'Design system documentation'),
            unit: 'day',
            quantity: 3,
            optional: true,
          },
        ],
      },
    ],
    milestones: [
      {
        title: text('Araştırma sonuçları', 'Research results'),
        startOffsetDays: 0,
        durationDays: 8,
        deliverables: [text('Bulgu raporu', 'Findings report')],
      },
      {
        title: text('Tel kafesler', 'Wireframes'),
        startOffsetDays: 8,
        durationDays: 8,
        deliverables: [
          text('Kullanıcı akışları', 'User flows'),
          text('Ana ekranların tel kafesleri', 'Wireframes of the main screens'),
        ],
      },
      {
        title: text('Son tasarım teslimi', 'Final design handover'),
        startOffsetDays: 16,
        durationDays: 10,
        deliverables: [
          text('Düzenlenebilir tasarım dosyaları', 'Editable design files'),
          text('Tıklanabilir prototip', 'Clickable prototype'),
        ],
      },
    ],
    stages: [
      { label: text('Peşinat', 'Deposit'), share: 40 },
      { label: text('Tel kafesler', 'Wireframes'), share: 30, milestone: 1 },
      { label: text('Son teslim', 'Final handover'), share: 30, milestone: 2 },
    ],
    terms: [
      VAT_TERM,
      text(
        'Her tasarım aşamasına iki revizyon turu dahildir.',
        'Each design phase includes two rounds of revisions.',
      ),
      text(
        'Yazılım geliştirme bu teklifin kapsamında değildir.',
        'Software development is not part of this quote.',
      ),
      SCOPE_TERM,
    ],
  },
  consulting: {
    title: text('Danışmanlık', 'Consulting'),
    sections: [
      {
        title: text('Başlangıç analizi', 'Initial analysis'),
        items: [
          {
            title: text('Mevcut durum analizi', 'Assessment of the current situation'),
            unit: 'day',
            quantity: 3,
          },
          {
            title: text('Paydaş görüşmeleri', 'Stakeholder interviews'),
            unit: 'hour',
            quantity: 8,
          },
        ],
      },
      {
        title: text('Danışmanlık', 'Consulting'),
        items: [
          {
            title: text('Yol haritası ve öneri raporu', 'Roadmap and recommendations'),
            unit: 'day',
            quantity: 4,
          },
          {
            title: text('Danışmanlık görüşmeleri', 'Consulting sessions'),
            description: text(
              'Haftalık çevrimiçi görüşmeler ve kısa görüşme özetleri.',
              'Weekly online sessions with short written summaries.',
            ),
            unit: 'hour',
            quantity: 12,
          },
          {
            title: text('Ekip eğitimi', 'Team training'),
            unit: 'day',
            quantity: 1,
            optional: true,
          },
        ],
      },
    ],
    milestones: [
      {
        title: text('Analiz raporu', 'Analysis report'),
        startOffsetDays: 0,
        durationDays: 10,
        deliverables: [text('Mevcut durum ve öncelikler', 'Current situation and priorities')],
      },
      {
        title: text('Yol haritası', 'Roadmap'),
        startOffsetDays: 10,
        durationDays: 15,
        deliverables: [
          text('Öneri raporu', 'Recommendations report'),
          text('Sunum toplantısı', 'Presentation meeting'),
        ],
      },
    ],
    stages: [
      { label: text('Başlangıç', 'Start'), share: 50 },
      { label: text('Yol haritası', 'Roadmap'), share: 50, milestone: 1 },
    ],
    terms: [
      VAT_TERM,
      text(
        'Seyahat ve konaklama giderleri dahil değildir.',
        'Travel and accommodation costs are not included.',
      ),
      text('Paylaşılan bilgiler gizli tutulur.', 'Information you share is kept confidential.'),
      SCOPE_TERM,
    ],
  },
};

/**
 * Fills an empty draft from a template, in the language of the quote. Terms from the sender profile
 * win over the ones in the template.
 */
export function applyTemplate(quote: Quote, templateId: TemplateId, taxRateBps: number): Quote {
  const template = TEMPLATES[templateId];
  const say = (value: Text) => value[quote.language];
  const milestoneId = (index: number) => `milestone-${index + 1}`;
  return {
    ...quote,
    title: say(template.title),
    sections: template.sections.map((section, sectionIndex) => ({
      id: `section-${sectionIndex + 1}`,
      title: say(section.title),
      items: section.items.map((item, itemIndex) => ({
        id: `item-${sectionIndex + 1}-${itemIndex + 1}`,
        title: say(item.title),
        description: item.description ? say(item.description) : '',
        unit: item.unit,
        quantityMilli: item.quantity * 1_000,
        unitPrice: 0,
        taxRateBps,
        discount: null,
        inclusion: item.optional ? 'optional' : 'included',
        unitCost: null,
        packageIds: null,
      })),
    })),
    schedule: {
      ...quote.schedule,
      milestones: template.milestones.map((milestone, index) => ({
        id: milestoneId(index),
        title: say(milestone.title),
        description: '',
        startOffsetDays: milestone.startOffsetDays,
        durationDays: milestone.durationDays,
        deliverables: milestone.deliverables.map(say),
      })),
    },
    paymentStages: template.stages.map((stage, index) => ({
      id: `stage-${index + 1}`,
      label: say(stage.label),
      shareBps: stage.share * 100,
      due:
        stage.milestone === undefined
          ? { kind: 'acceptance' }
          : { kind: 'milestone', milestoneId: milestoneId(stage.milestone) },
    })),
    terms: quote.terms.trim() === '' ? template.terms.map(say).join('\n') : quote.terms,
  };
}
