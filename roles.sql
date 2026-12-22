do $$begin
 if not exists(select 1 from pg_roles where rolname='ic_app') then create role ic_app login; end if;
 if not exists(select 1 from pg_roles where rolname='ic_worker') then create role ic_worker login; end if;
end$$;
alter role ic_app password 'APP_SECRET';
alter role ic_worker password 'WORKER_SECRET';
