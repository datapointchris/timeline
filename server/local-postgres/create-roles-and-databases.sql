-- The two roles and two databases the production cluster gives timeline, on a Postgres a developer or a test
-- suite starts. Role timeline owns the databases and runs the migrations. Role timeline_app is what the server
-- logs in as. initialize-databases.sh runs this file, then gives each database its grants.
CREATE ROLE timeline LOGIN PASSWORD 'timeline';
CREATE ROLE timeline_app LOGIN PASSWORD 'timeline_app';

CREATE DATABASE timeline OWNER timeline;
CREATE DATABASE timeline_test OWNER timeline;
