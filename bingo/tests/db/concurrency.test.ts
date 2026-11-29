import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupUsers, createUser, makeOffer, publishRequest, type TestUser } from './helpers';

let buyerA: TestUser;
let buyerB: TestUser;
let sellerX: TestUser;
let sellerY: TestUser;

beforeAll(async () => {
  [buyerA, buyerB, sellerX, sellerY] = await Promise.all([
    createUser('AcheteurA', '88383'),
    createUser('AcheteurB', '88160'),
    createUser('VendeurX', '88160'),
    createUser('VendeurY', '88429'),
  ]);
});
afterAll(cleanupUsers);

describe('réservations simultanées', () => {
  it('deux acceptations en même temps sur une demande : une seule réussit', async () => {
    const req = await publishRequest(buyerA, { title: 'Meuleuse d’angle', budget_cents: 6000 });
    const o1 = await makeOffer(sellerX, req, { title: 'Meuleuse Bosch', price: 5000 });
    const o2 = await makeOffer(sellerY, req, { title: 'Meuleuse Makita', price: 5500 });
    const results = await Promise.all([buyerA.client.rpc('accept_offer', { p_offer_id: o1 }), buyerA.client.rpc('accept_offer', { p_offer_id: o2 })]);
    const ok = results.filter((r) => !r.error);
    expect(ok).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.hint).toBe('REQUEST_NOT_OPEN');
    const { data } = await buyerA.client.from('offers').select('status').eq('request_id', req);
    expect(data?.map((d) => d.status).sort()).toEqual(['accepted', 'on_hold']);
  });

  it('le même objet proposé à deux acheteurs ne peut pas être réservé deux fois', async () => {
    const itemId = crypto.randomUUID();
    expect((await sellerX.client.from('items').insert({ id: itemId, owner_id: sellerX.id, title: 'Scie sauteuse Festool', category: 'outillage', commune_insee: '88160' })).error).toBeNull();
    const reqA = await publishRequest(buyerA, { title: 'Scie sauteuse', budget_cents: 20000 });
    const reqB = await publishRequest(buyerB, { title: 'Scie sauteuse pendulaire', budget_cents: 20000, commune_insee: '88160' });
    const offA = await makeOffer(sellerX, reqA, { itemId, price: 15000 });
    const offB = await makeOffer(sellerX, reqB, { itemId, price: 15000 });
    const results = await Promise.all([buyerA.client.rpc('accept_offer', { p_offer_id: offA }), buyerB.client.rpc('accept_offer', { p_offer_id: offB })]);
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.hint).toBe('ITEM_UNAVAILABLE');
    const { data: item } = await sellerX.client.from('items').select('status').eq('id', itemId).single();
    expect(item?.status).toBe('reserved');
  });

  it('annuler une remise remet la demande et l’objet à disposition', async () => {
    const req = await publishRequest(buyerA, { title: 'Nettoyeur haute pression', budget_cents: 9000 });
    const o1 = await makeOffer(sellerX, req, { price: 8000 });
    const o2 = await makeOffer(sellerY, req, { price: 8500 });
    expect((await buyerA.client.rpc('accept_offer', { p_offer_id: o1 })).error).toBeNull();
    expect((await sellerX.client.rpc('cancel_deal', { p_offer_id: o1, p_reason: 'Imprévu' })).error).toBeNull();
    const { data: r } = await buyerA.client.from('requests').select('status, accepted_offer_id').eq('id', req).single();
    expect(r).toEqual({ status: 'open', accepted_offer_id: null });
    const { data: offers } = await buyerA.client.from('offers').select('id, status').eq('request_id', req);
    expect(offers?.find((o) => o.id === o2)?.status).toBe('pending');
    expect(offers?.find((o) => o.id === o1)?.status).toBe('cancelled');
  });

  it('la remise n’est terminée qu’après la confirmation des deux participants', async () => {
    const req = await publishRequest(buyerB, { title: 'Établi pliant', budget_cents: 5000, commune_insee: '88160' });
    const o = await makeOffer(sellerY, req, { price: 4500 });
    expect((await buyerB.client.rpc('accept_offer', { p_offer_id: o })).error).toBeNull();
    expect((await sellerY.client.rpc('confirm_handover', { p_offer_id: o })).data).toBe('waiting');
    expect((await buyerB.client.rpc('leave_review', { p_offer_id: o, p_rating: 5 })).error?.hint).toBe('NOT_COMPLETED');
    expect((await buyerB.client.rpc('confirm_handover', { p_offer_id: o })).data).toBe('completed');
    expect((await buyerB.client.rpc('leave_review', { p_offer_id: o, p_rating: 5, p_comment: 'Parfait' })).error).toBeNull();
    const { data: r } = await buyerB.client.from('requests').select('status').eq('id', req).single();
    expect(r?.status).toBe('fulfilled');
  });
});
