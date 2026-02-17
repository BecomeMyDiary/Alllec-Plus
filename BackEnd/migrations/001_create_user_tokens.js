export async function up(knex) {
  await knex.schema.createTable('user_tokens', table => {
    table.increments('id').primary();
    table.string('email').notNullable().unique();
    table.text('access_token').notNullable();
    table.text('refresh_token');
    table.timestamp('expires_at');
    table.timestamp('created_at').defaultTo(knex.fn.now());
  });
}

export async function down(knex) {
  await knex.schema.dropTable('user_tokens');
}
