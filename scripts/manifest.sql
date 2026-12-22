select json_build_object(
'counts',(select json_object_agg(name,n) from (
select 'policies' name,count(*) n from policies union all
select 'claims',count(*) from claims union all select 'audit',count(*) from audit union all
select 'payments',count(*) from payments union all select 'documents',count(*) from documents union all
select 'decisions',count(*) from decisions union all select 'deliveries',count(*) from deliveries union all
select 'reviews',count(*) from reviews union all select 'confirmations',count(*) from confirmations
) q),
'ledger', (select coalesce(sum(amount),0) from payments),
'auditHash',(select encode(sha256(convert_to(coalesce(string_agg(row_to_json(a)::text,',' order by seq),''),'UTF8')),'hex') from audit a),
'archives',coalesce((select json_agg(json_build_array(id,digest) order by id) from documents where content is null),'[]'),
'confirmed',coalesce((select json_agg(json_build_array(claim,c.receipt,amount) order by claim) from confirmations c join payments using(claim)),'[]'),
'badPayments',(select count(*) from payments p join claims c on c.id=p.claim where p.amount<>c.payout or c.status<>'settled'),
'badApprovals',(select count(*) from (select claim from decisions where action='approve' group by claim having count(*)>1) q),
'missingEvidence',(select count(*) from claims c where status in ('review','approved','settled') and not exists(select 1 from documents d where d.claim=c.id)),
'failed',(select count(*) from deliveries where status='failed'),
'aged',(select count(*) from deliveries where status='queued' and due < now()-interval '5 minutes')
);
