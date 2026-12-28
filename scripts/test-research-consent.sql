-- Run on an isolated DB with all research migrations installed (up to research_invite_codes). Rolls back fixtures.
begin;
set local role service_role;
do $$
declare r record; w record;
begin
 select * into r from public.research_submit_response('giocatori','padel-surveys-v2','{"synthetic":["test"]}',null,repeat('a',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v1');
 assert r.code='accepted';
 assert (select expires_at=acquired_at+interval '90 days' from research_private.survey_responses where id=r.response_id);
 assert (select age_band='14_17' and expires_at=acquired_at+interval '24 months' from research_private.consent_evidence where subject_hash=repeat('a',64));
 select * into r from public.research_submit_response('giocatori','padel-surveys-v2','{"synthetic":["test"]}',null,repeat('a',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v1'); assert r.code='duplicate';
 select * into r from public.research_withdraw('response',repeat('a',64),repeat('d',64)); assert r.code='revoked';
 assert not exists(select 1 from research_private.survey_responses where idempotency_hash=repeat('a',64));
 assert (select withdrawn_at is not null from research_private.consent_evidence where subject_hash=repeat('a',64));
 select * into r from public.research_submit_response('giocatori','padel-surveys-v2','{"synthetic":["test"]}',null,repeat('a',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v1'); assert r.code='conflict';
 select * into r from public.research_submit_contact('synthetic@example.test',true,false,'padel-research-privacy-v1',repeat('e',64),repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert (select expires_at=acquired_at+interval '90 days' from research_private.survey_contacts where id=r.contact_id);
 select * into r from public.research_withdraw('contact',repeat('e',64),repeat('d',64)); assert r.code='revoked';
 assert not exists(select 1 from research_private.survey_contacts where idempotency_hash=repeat('e',64));
 -- Expired consent evidence purges; unexpired proof survives response/contact deletion.
 update research_private.consent_evidence set expires_at=now()-interval '1 second' where subject_hash=repeat('a',64);
 perform public.research_delete_expired();
 assert not exists(select 1 from research_private.consent_evidence where subject_hash=repeat('a',64));
 assert exists(select 1 from research_private.consent_evidence where subject_hash=repeat('e',64));
-- Small cells are absent until there are at least five distinct responses.
 insert into research_private.survey_responses(survey_type,survey_version,answers,idempotency_hash,payload_hash)
 select 'circoli','padel-surveys-v2','{"synthetic_question":["synthetic_answer"]}',lpad(i::text,64,'0'),repeat('b',64) from generate_series(1,4) i;
 assert not exists(select 1 from research_private.response_distribution where question_id='synthetic_question');
 insert into research_private.survey_responses(survey_type,survey_version,answers,idempotency_hash,payload_hash)
 values ('circoli','padel-surveys-v2','{"synthetic_question":["synthetic_answer"]}',lpad('5',64,'0'),repeat('b',64));
 assert (select response_count=5 from research_private.response_distribution where question_id='synthetic_question');
-- v5: player texts kept outside the aggregate view; contact by phone; adults only; old RPCs still work.
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}','{"zone":"Prati"}',null,repeat('1',64),repeat('b',64),repeat('c',64),'14_17','padel-research-privacy-v2');
 assert r.code='accepted';
 assert (select answer_texts->>'zone'='Prati' from research_private.survey_responses where id=r.response_id);
 begin perform public.research_submit_response('circoli','padel-surveys-v4','{"role":["owner"]}','{"zone":"Prati"}',null,repeat('2',64),repeat('b',64),repeat('c',64),'18_plus','padel-research-privacy-v2'); raise exception 'club texts should be rejected'; exception when check_violation then null; end;
 begin perform public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('3',64),repeat('b',64),repeat('c',64),'18_plus','padel-research-privacy-v1'); raise exception 'v1 privacy should be rejected by v5 rpc'; exception when raise_exception then null; end;
 select * into r from public.research_submit_contact(null,'+393331234567','Anna',true,false,'padel-research-privacy-v2',repeat('4',64),repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert (select email is null and phone='+393331234567' and contact_name='Anna' from research_private.survey_contacts where id=r.contact_id);
 begin perform public.research_submit_contact(null,'+393331234567',null,true,false,'padel-research-privacy-v2',repeat('5',64),repeat('f',64),repeat('c',64),'14_17'); raise exception 'minor contact should be rejected'; exception when raise_exception then null; end;
 begin perform public.research_submit_contact(null,null,null,true,false,'padel-research-privacy-v2',repeat('6',64),repeat('f',64),repeat('c',64),'18_plus'); raise exception 'empty contact should be rejected'; exception when check_violation then null; end;
 insert into research_private.survey_responses(survey_type,survey_version,answers,answer_texts,idempotency_hash,payload_hash)
 select 'giocatori','padel-players-v5','{"sport":["padel"]}','{"zone":"Prati"}',lpad(i::text,64,'7'),repeat('b',64) from generate_series(1,5) i;
 assert not exists(select 1 from research_private.response_distribution where answer_value='Prati');
 assert exists(select 1 from research_private.response_distribution where survey_version='padel-players-v5' and question_id='sport');
-- v3 informativa (email al team): v2 e v3 accettate in transizione, valori ignoti respinti.
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('8',64),repeat('b',64),repeat('9',64),'18_plus','padel-research-privacy-v3'); assert r.code='accepted';
 assert (select privacy_version='padel-research-privacy-v3' from research_private.consent_evidence where purpose='response' and subject_hash=repeat('8',64));
 select * into r from public.research_submit_contact(null,'+393331234568',null,true,false,'padel-research-privacy-v3',repeat('9',64),repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert public.research_notification_allowed();
 select * into w from public.research_withdraw('response',repeat('8',64),repeat('9',64)); assert w.code='revoked' and w.email_notified;
 select * into w from public.research_withdraw('response',repeat('a',64),repeat('9',64)); assert w.code='revoked' and not w.email_notified;
-- v4 informativa: risposte a 12 mesi solo con consenso v4; v3 resta a 90 giorni; recapiti sempre a 90 giorni.
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('d',64),repeat('b',64),repeat('9',64),'18_plus','padel-research-privacy-v4'); assert r.code='accepted';
 assert (select expires_at = acquired_at + interval '12 months' from research_private.survey_responses where idempotency_hash=repeat('d',64));
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('e',64),repeat('b',64),repeat('9',64),'18_plus','padel-research-privacy-v3'); assert r.code='accepted';
 assert (select expires_at <= acquired_at + interval '91 days' from research_private.survey_responses where idempotency_hash=repeat('e',64));
 select * into r from public.research_submit_contact(null,'+393331234569',null,true,false,'padel-research-privacy-v4',repeat('f',63)||'0',repeat('f',64),repeat('c',64),'18_plus'); assert r.code='accepted';
 assert (select expires_at <= acquired_at + interval '91 days' from research_private.survey_contacts where idempotency_hash=repeat('f',63)||'0');
 select * into w from public.research_withdraw('response',repeat('d',64),repeat('9',64)); assert w.code='revoked' and w.email_notified;
-- v5 informativa (team#195, codice invito): risposte a 12 mesi; il codice si segna a parte e va solo sul recapito del circolo.
 select * into r from public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('7',64),repeat('b',64),repeat('9',64),'18_plus','padel-research-privacy-v5'); assert r.code='accepted';
 assert (select expires_at = acquired_at + interval '12 months' from research_private.survey_responses where idempotency_hash=repeat('7',64));
 assert public.research_mark_invite('7K2M9Q4XAB');
 assert not public.research_mark_invite('7K2M9Q4XAB');
 begin perform public.research_mark_invite('7k2m9q4xab'); raise exception 'lowercase invite should be rejected'; exception when raise_exception then if sqlerrm <> 'invalid_invite' then raise; end if; end;
 assert (select completed_on = (now() at time zone 'Europe/Rome')::date and expires_at = ((completed_on + interval '12 months 1 day') at time zone 'Europe/Rome') and (expires_at at time zone 'Europe/Rome')::time = '00:00' from research_private.invite_completions where code='7K2M9Q4XAB');
 select * into r from public.research_submit_invite_contact('7K2M9Q4XAB',' Anna ','padel-research-privacy-v5',repeat('6',64),repeat('f',64),repeat('3',64),'18_plus'); assert r.code='accepted';
 assert (select email is null and phone is null and club_name is null and contact_name='Anna' and invite_code='7K2M9Q4XAB' and research_contact and not marketing_opt_in and expires_at <= acquired_at + interval '91 days' from research_private.survey_contacts where id=r.contact_id);
 assert exists(select 1 from research_private.consent_evidence where purpose='contact' and subject_hash=repeat('6',64) and privacy_version='padel-research-privacy-v5' and age_band='18_plus');
 select * into w from public.research_submit_invite_contact('7K2M9Q4XAB',' Anna ','padel-research-privacy-v5',repeat('6',64),repeat('f',64),repeat('3',64),'18_plus'); assert w.code='duplicate' and w.contact_id=r.contact_id;
 select * into w from public.research_submit_invite_contact('7K2M9Q4XAB',null,'padel-research-privacy-v5',repeat('6',64),repeat('e',64),repeat('3',64),'18_plus'); assert w.code='conflict';
 begin perform public.research_submit_invite_contact('7K2M9Q4XAB',null,'padel-research-privacy-v4',repeat('2',64),repeat('f',64),repeat('3',64),'18_plus'); raise exception 'v4 invite contact should be rejected'; exception when raise_exception then if sqlerrm <> 'invalid_consent' then raise; end if; end;
 begin perform public.research_submit_invite_contact('7K2M9Q4XAB',null,'padel-research-privacy-v5',repeat('2',64),repeat('f',64),repeat('3',64),'14_17'); raise exception 'minor invite contact should be rejected'; exception when raise_exception then if sqlerrm <> 'invalid_consent' then raise; end if; end;
 begin insert into research_private.survey_contacts(email,phone,research_contact,marketing_opt_in,privacy_version,idempotency_hash,payload_hash) values (null,null,true,false,'padel-research-privacy-v5',repeat('1',64),repeat('f',64)); raise exception 'contact without channel should be rejected'; exception when check_violation then null; end;
 assert (select x->'contacts' @> jsonb_build_array(jsonb_build_object('contact_name','Anna','invite_code','7K2M9Q4XAB','email',null)) and x->'completed_invites' = '["7K2M9Q4XAB"]'::jsonb from (select public.research_club_contacts_for_hub() x) t);
 insert into research_private.invite_completions(code, expires_at) values ('ABCDEFGHJK', now() - interval '1 second');
 assert (select x->'completed_invites' = '["7K2M9Q4XAB"]'::jsonb from (select public.research_club_contacts_for_hub() x) t);
 perform public.research_delete_expired();
 assert not exists(select 1 from research_private.invite_completions where code='ABCDEFGHJK');
 assert exists(select 1 from research_private.invite_completions where code='7K2M9Q4XAB');
 begin perform public.research_submit_response('giocatori','padel-players-v5','{"sport":["padel"]}',null,null,repeat('0',64),repeat('b',64),repeat('c',64),'18_plus','padel-research-privacy-v6'); raise exception 'unknown privacy should be rejected'; exception when raise_exception then if sqlerrm <> 'invalid_consent' then raise; end if; end;
 -- Survey beauty: audience, versione e informativa insieme; 12 mesi; fuori dall'export dei circoli; revoca con avviso.
 select * into r from public.research_submit_response('beauty','beauty-v1','{"role":["owner"]}','{"roleOther":"x"}',null,repeat('ab',32),repeat('b',64),repeat('ac',32),'not_collected','beauty-research-privacy-v1'); assert r.code='accepted';
 assert (select expires_at = acquired_at + interval '12 months' and survey_type='beauty' from research_private.survey_responses where id=r.response_id);
 begin perform public.research_submit_response('beauty','beauty-v1','{}',null,null,repeat('ad',32),repeat('b',64),repeat('ac',32),'not_collected','padel-research-privacy-v5'); raise exception 'beauty with padel notice should be rejected'; exception when raise_exception then if sqlerrm <> 'invalid_consent' then raise; end if; end;
 begin perform public.research_submit_response('circoli','padel-clubs-v6','{}',null,null,repeat('ad',32),repeat('b',64),repeat('ac',32),'not_collected','beauty-research-privacy-v1'); raise exception 'clubs with beauty notice should be rejected'; exception when raise_exception then if sqlerrm <> 'invalid_consent' then raise; end if; end;
 begin perform public.research_submit_response('beauty','padel-clubs-v6','{}',null,null,repeat('ad',32),repeat('b',64),repeat('ac',32),'not_collected','beauty-research-privacy-v1'); raise exception 'beauty with clubs version should be rejected'; exception when raise_exception then if sqlerrm <> 'invalid_consent' then raise; end if; end;
 select * into r from public.research_submit_response('circoli','padel-clubs-v6','{"role":["owner"]}',null,null,repeat('ae',32),repeat('b',64),repeat('ac',32),'not_collected','padel-research-privacy-v5'); assert r.code='accepted';
 select * into r from public.research_submit_club_contact('salone@example.test',null,null,true,false,'beauty-research-privacy-v1',repeat('af',32),repeat('f',64),repeat('ac',32),'18_plus','Salone prova','Mattina'); assert r.code='accepted';
 select * into r from public.research_submit_invite_contact('BCDEFGHJKM',null,'beauty-research-privacy-v1',repeat('ba',32),repeat('f',64),repeat('ac',32),'18_plus'); assert r.code='accepted';
 assert public.research_mark_invite('BCDEFGHJKM','beauty');
 assert (select survey='beauty' from research_private.invite_completions where code='BCDEFGHJKM');
 assert (select survey='circoli' from research_private.invite_completions where code='7K2M9Q4XAB');
 assert (select x->'completed_invites' = '["7K2M9Q4XAB"]'::jsonb and x::text not like '%Salone%' and x::text not like '%BCDEFGHJKM%' from (select public.research_club_contacts_for_hub() x) t);
 -- Export beauty per Team Hub: solo beauty, senza risposte; la revoca del recapito lo toglie e lascia il codice compilato.
 assert (select x->'completed_invites' = '["BCDEFGHJKM"]'::jsonb and jsonb_array_length(x->'contacts')=2 and x->'contacts' @> '[{"club_name":"Salone prova"},{"invite_code":"BCDEFGHJKM"}]' and x::text not like '%7K2M9Q4XAB%' and x::text not like '%owner%' from (select public.research_beauty_contacts_for_hub() x) t);
 perform public.research_withdraw('contact',repeat('ba',32),repeat('bc',32));
 assert (select x->'completed_invites' = '["BCDEFGHJKM"]'::jsonb and jsonb_array_length(x->'contacts')=1 from (select public.research_beauty_contacts_for_hub() x) t);
 select * into w from public.research_withdraw('response',repeat('ab',32),repeat('bc',32)); assert w.code='revoked' and w.email_notified;
end $$;
set local role anon;
do $$ begin
 begin perform public.research_withdraw('response',repeat('a',64),repeat('d',64)); raise exception 'anon should be denied'; exception when insufficient_privilege then null; end;
 begin perform 1 from research_private.survey_responses; raise exception 'anon should be denied'; exception when insufficient_privilege then null; end;
 begin perform public.research_mark_invite('7K2M9Q4XAB'); raise exception 'anon should be denied'; exception when insufficient_privilege then null; end;
 begin perform public.research_beauty_contacts_for_hub(); raise exception 'anon should be denied'; exception when insufficient_privilege then null; end;
 begin perform public.research_club_contacts_for_hub(); raise exception 'anon should be denied'; exception when insufficient_privilege then null; end;
end $$;
rollback;
