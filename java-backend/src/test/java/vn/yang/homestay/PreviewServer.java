package vn.yang.homestay;

import io.zonky.test.db.postgres.embedded.EmbeddedPostgres;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.boot.SpringApplication;
import org.springframework.context.ConfigurableApplicationContext;

/** Local QA only: a fresh PostgreSQL database and live files from a chosen checkout. */
public final class PreviewServer {
  private PreviewServer() {}

  public static void main(String[] args) throws Exception {
    if (args.length != 3) {
      throw new IllegalArgumentException("Usage: PreviewServer repository-root public-files-root port");
    }
    Path repository = Path.of(args[0]).toAbsolutePath().normalize();
    Path publicFiles = Path.of(args[1]).toAbsolutePath().normalize();
    int port = Integer.parseInt(args[2]);
    if (port < 1024 || port > 65535 || !Files.isDirectory(publicFiles.resolve("customer"))) {
      throw new IllegalArgumentException("Expected a local public directory and an unprivileged port");
    }
    EmbeddedPostgres postgres = EmbeddedPostgres.builder()
        .setServerConfig("listen_addresses", "127.0.0.1")
        .setServerConfig("shared_buffers", "32MB")
        .setServerConfig("max_connections", "16")
        .start();
    ConfigurableApplicationContext[] context = new ConfigurableApplicationContext[1];
    AtomicBoolean closed = new AtomicBoolean();
    Runnable cleanup = () -> {
      if (!closed.compareAndSet(false, true)) return;
      if (context[0] != null) context[0].close();
      try { postgres.close(); } catch (Exception failure) {
        System.err.println("Local QA database shutdown: " + failure.getClass().getSimpleName());
      }
    };
    Runtime.getRuntime().addShutdownHook(new Thread(cleanup, "preview-cleanup"));
    try {
      Path migrations = repository.resolve("database/supabase");
      try (var connection = postgres.getPostgresDatabase().getConnection();
          var statement = connection.createStatement();
          var files = Files.list(migrations)) {
        statement.execute("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;");
        for (Path file : files.filter(p -> p.getFileName().toString().matches("[0-9]{3}_.*\\.sql"))
            .sorted().toList()) {
          statement.execute(Files.readString(file));
        }
      }
      context[0] = SpringApplication.run(YangHomestayApplication.class,
          "--server.address=127.0.0.1", "--server.port=" + port,
          "--spring.datasource.url=" + postgres.getJdbcUrl("postgres", "postgres"),
          "--spring.datasource.username=postgres", "--spring.datasource.password=",
          "--spring.datasource.hikari.maximum-pool-size=4",
          "--server.servlet.session.cookie.secure=false",
          "--yanghomestay.demo.ephemeral=true", "--yanghomestay.reception.enabled=true",
          "--spring.web.resources.static-locations=" + publicFiles.toUri() + ",classpath:/static/",
          "--spring.web.resources.cache.period=0", "--spring.web.resources.chain.cache=false");
      Path stopFile = repository.resolve("java-backend/target/preview.stop");
      Files.deleteIfExists(stopFile);
      Thread stopWatcher = new Thread(() -> {
        try {
          while (!Files.exists(stopFile)) Thread.sleep(250);
          cleanup.run();
        } catch (InterruptedException interrupted) {
          Thread.currentThread().interrupt();
        }
      }, "local-preview-stop-file");
      stopWatcher.setDaemon(true);
      stopWatcher.start();
      System.out.println("LOCAL_QA_READY http://127.0.0.1:" + port + "/customer/");
    } catch (Exception failure) {
      cleanup.run();
      throw failure;
    }
  }
}
