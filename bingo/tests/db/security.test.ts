import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { admin, anon, cleanupUsers, createUser, JPEG, makeOffer, publishRequest, type TestUser } from './helpers';

let buyer: TestUser;
let seller: TestUser;
let third: TestUser;
let requestId: string;
let itemId: string;
let itemPhoto: string;
let offerPhoto: string;
let offerId: string;
let conversationId: string;

beforeAll(async () => {
  buyer = await createUser('Acheteuse', '88383');
  seller = await createUser('Vendeur', '88160');
  third = await createUser('Tiers', '88429');

  // Placard privé du vendeur, avec photo et prix minimum.
  itemId = crypto.randomUUID();
  itemPhoto = `${seller.id}/${itemId}.jpg`;
  expect((await seller.client.storage.from('item-photos').upload(itemPhoto, JPEG, { contentType: 'image/jpeg' })).error).toBeNull();
  const { error: itemError } = await seller.client.from('items').insert({
    id: itemId, owner_id: seller.id, category: 'outillage', title: 'Boulonneuse Makita DTW285Z', reference: 'DTW285Z',
    min_price_cents: 8000, photo_paths: [itemPhoto], in_closet: true, commune_insee: '88160',
  });
  expect(itemError).toBeNull();

  requestId = await publishRequest(buyer, { title: 'Boulonneuse Makita', reference: 'DTW-285', budget_cents: 12000 });

  offerPhoto = `${seller.id}/${crypto.randomUUID()}.jpg`;
  expect((await seller.client.storage.from('offer-photos').upload(offerPhoto, JPEG, { contentType: 'image/jpeg' })).error).toBeNull();
  offerId = await makeOffer(seller, requestId, { itemId, photos: [offerPhoto], price: 11000 });
  const { data: conv } = await seller.client.from('conversations').select('id').eq('offer_id', offerId).single();
  conversationId = conv!.id;
  expect((await seller.client.rpc('send_message', { p_conversation_id: conversationId, p_body: 'Adresse : 3 rue privée', p_kind: 'address' })).error).toBeNull();
});

afterAll(cleanupUsers);

describe('placard privé', () => {
  it('reste invisible pour les autres membres, l’acheteur compris', async () => {
    for (const u of [third, buyer]) {
      const { data } = await u.client.from('items').select('id, min_price_cents').eq('id', itemId);
      expect(data).toEqual([]);
    }
    const { data: anonData } = await anon().from('items').select('id').eq('id', itemId);
    expect(anonData ?? []).toEqual([]);
  });

  it('est visible par son propriétaire', async () => {
    const { data } = await seller.client.from('items').select('id, min_price_cents').eq('id', itemId).single();
    expect(data?.min_price_cents).toBe(8000);
  });

  it('protège ses photos : ni téléchargement ni lien signé pour les autres', async () => {
    for (const u of [third, buyer]) {
      const dl = await u.client.storage.from('item-photos').download(itemPhoto);
      expect(dl.data).toBeNull();
      const signed = await u.client.storage.from('item-photos').createSignedUrl(itemPhoto, 60);
      expect(signed.data).toBeNull();
    }
    const publicUrl = admin.storage.from('item-photos').getPublicUrl(itemPhoto).data.publicUrl;
    const res = await fetch(publicUrl);
    expect(res.ok).toBe(false);
    expect((await seller.client.storage.from('item-photos').download(itemPhoto)).data).not.toBeNull();
  });

  it('ne déclenche pas d’alerte quand le budget est sous le prix minimum… mais en déclenche au-dessus', async () => {
    const { data } = await seller.client.from('notifications').select('type, title').eq('type', 'closet_match');
    expect(data?.length).toBeGreaterThanOrEqual(1);
    expect(data?.[0].title).toContain('Boulonneuse Makita DTW285Z');
    const low = await publishRequest(third, { title: 'Boulonneuse Makita DTW285', budget_cents: 5000 });
    const { data: matches } = await seller.client.from('closet_matches').select('request_id').eq('request_id', low);
    expect(matches).toEqual([]);
  });
});

describe('offres, messages et photos d’offre', () => {
  it('sont réservés aux deux participants', async () => {
    for (const table of ['offers', 'conversations', 'messages', 'appointments'] as const) {
      const { data } = await third.client.from(table).select('*');
      expect(data ?? []).toEqual([]);
    }
    const { data: messages } = await buyer.client.from('messages').select('body').eq('conversation_id', conversationId);
    expect(messages?.map((m) => m.body)).toContain('Adresse : 3 rue privée');
  });

  it('les photos d’offre sont visibles par l’acheteur, pas par un tiers', async () => {
    expect((await buyer.client.storage.from('offer-photos').createSignedUrl(offerPhoto, 60)).data?.signedUrl).toBeTruthy();
    expect((await third.client.storage.from('offer-photos').createSignedUrl(offerPhoto, 60)).data).toBeNull();
    expect((await third.client.storage.from('offer-photos').download(offerPhoto)).data).toBeNull();
  });

  it('un tiers ne peut ni écrire dans la conversation ni accepter l’offre', async () => {
    const send = await third.client.rpc('send_message', { p_conversation_id: conversationId, p_body: 'intrus' });
    expect(send.error?.hint).toBe('CONVERSATION_NOT_FOUND');
    const accept = await third.client.rpc('accept_offer', { p_offer_id: offerId });
    expect(accept.error?.hint).toBe('OFFER_NOT_FOUND');
  });

  it('aucune écriture directe dans les offres', async () => {
    const { error } = await seller.client.from('offers').insert({ request_id: requestId, buyer_id: buyer.id, seller_id: seller.id, item_id: itemId, title: 'x', condition: 'bon', price_cents: 100, client_token: crypto.randomUUID() });
    expect(error).not.toBeNull();
    const upd = await buyer.client.from('offers').update({ status: 'completed' }).eq('id', offerId).select();
    expect(upd.data ?? []).toEqual([]);
  });

  it('un envoi répété avec le même jeton ne crée pas de doublon', async () => {
    const r2 = await publishRequest(buyer, { title: 'Perceuse sans fil', budget_cents: 5000 });
    const token = crypto.randomUUID();
    const args = { p_request_id: r2, p_client_token: token, p_item_id: null, p_item: { title: 'Perceuse Bosch' }, p_offer: { condition: 'bon', price_cents: 4000 } };
    const a = await seller.client.rpc('create_offer', args);
    const b = await seller.client.rpc('create_offer', args);
    expect(a.error).toBeNull();
    expect(b.data).toBe(a.data);
  });
});

describe('demandes', () => {
  it('on ne publie pas au nom d’un autre membre', async () => {
    const { error } = await third.client.from('requests').insert({ buyer_id: buyer.id, category: 'outillage', title: 'Usurpation', budget_cents: 1000, commune_insee: '88383' });
    expect(error).not.toBeNull();
  });

  it('les statuts sensibles ne se modifient pas directement', async () => {
    const { error } = await buyer.client.from('requests').update({ status: 'fulfilled' }).eq('id', requestId);
    expect(error).not.toBeNull();
    const other = await third.client.from('requests').update({ title: 'Piratée' }).eq('id', requestId).select();
    expect(other.data ?? []).toEqual([]);
  });

  it('la commune affichée vient du référentiel, pas du navigateur', async () => {
    const { data } = await anon().from('requests').select('commune_name, lat, lon').eq('id', requestId).single();
    expect(data?.commune_name).toBe('Remiremont');
  });

  it('la recherche ignore espaces et tirets mais distingue les modèles', async () => {
    const find = async (q: string) =>
      ((await anon().rpc('match_requests', { p_title: q, p_lat: 48.16336, p_lon: 6.47951, p_radius_km: 30 })).data ?? []).map((r: { id: string }) => r.id);
    expect(await find('Makita DTW 285')).toContain(requestId);
    expect(await find('dtw285')).toContain(requestId);
    expect(await find('Makita DTW300')).not.toContain(requestId);
  });
});

describe('signalements et notifications', () => {
  it('les notifications d’une même conversation sont regroupées', async () => {
    for (const body of ['un', 'deux', 'trois']) {
      expect((await seller.client.rpc('send_message', { p_conversation_id: conversationId, p_body: body })).error).toBeNull();
    }
    const { data } = await buyer.client.from('notifications').select('count, title').eq('group_key', `conv:${conversationId}`).is('read_at', null);
    expect(data).toHaveLength(1);
    expect(data![0].count).toBeGreaterThanOrEqual(4);
    expect(data![0].title).toMatch(/nouveaux messages de Vendeur/);
  });

  it('un signalement n’est lisible que par son auteur et la modération', async () => {
    const { data: reportId, error } = await buyer.client.rpc('report_content', { p_target_type: 'offer', p_target_id: offerId, p_reason: 'arnaque', p_details: 'test' });
    expect(error).toBeNull();
    expect((await third.client.from('reports').select('id').eq('id', reportId as string)).data).toEqual([]);
    expect((await buyer.client.from('reports').select('id').eq('id', reportId as string)).data).toHaveLength(1);
    const notAdmin = await buyer.client.rpc('admin_resolve_report', { p_report_id: reportId, p_action: 'dismiss' });
    expect(notAdmin.error?.hint).toBe('ADMIN_ONLY');
  });

  it('un membre bloqué ne peut plus faire d’offre', async () => {
    const r3 = await publishRequest(buyer, { title: 'Ponceuse orbitale', budget_cents: 5000 });
    expect((await buyer.client.rpc('block_user', { p_user_id: third.id })).error).toBeNull();
    const res = await third.client.rpc('create_offer', { p_request_id: r3, p_client_token: crypto.randomUUID(), p_item: { title: 'Ponceuse' }, p_offer: { condition: 'bon', price_cents: 3000 } });
    expect(res.error?.hint).toBe('BLOCKED');
  });
});
